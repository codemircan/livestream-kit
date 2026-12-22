import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  GoneException,
  Header,
  Headers,
  Inject,
  Post,
  UnsupportedMediaTypeException,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { Database, TransactionConflict } from '../database/database.js';
import { instanceAdmin, normalizeEmail, users, workspaces } from '../database/schema.js';
import { hashPassword } from './password.js';
import { SetupLimit } from './setup-limit.js';

const credentials = z.strictObject({
  email: z
    .string()
    .max(320)
    .transform(normalizeEmail)
    .pipe(
      z
        .email()
        .max(254)
        .refine((email) => {
          const at = email.indexOf('@');
          return (
            at <= 64 &&
            email
              .slice(at + 1)
              .split('.')
              .every((label) => label.length <= 63 && !label.endsWith('-'))
          );
        }),
    ),
  password: z.string().refine((value) => {
    // Bound work before counting Unicode code points. Preserve whitespace verbatim.
    if (value.length > 256 || !value.isWellFormed() || value.includes('\0') || !value.trim())
      return false;
    const length = Array.from(value).length;
    return length >= 15 && length <= 128;
  }),
});

@Controller('auth')
export class DisabledRegistrationController {
  @Post('register')
  register() {
    throw new GoneException();
  }
}

@Controller('setup')
export class SetupController {
  constructor(@Inject(Database) private readonly database: Database) {}

  @Get('status')
  @Header('Cache-Control', 'no-store')
  async status() {
    const state = await this.database.setupState();
    if (state === 'blocked') throw new ConflictException();
    return { setupRequired: state === 'required' };
  }

  @Post('initialize')
  @UseGuards(SetupLimit)
  async initialize(@Body() body: unknown, @Headers('content-type') contentType?: string) {
    if (contentType?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') {
      throw new UnsupportedMediaTypeException();
    }
    const parsed = credentials.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    if ((await this.database.setupState()) !== 'required') throw new ConflictException();

    const { email, password } = parsed.data;
    const passwordHash = await hashPassword(password);
    const initial = email.match(/^[a-z]/)?.[0]?.toUpperCase();
    const name = initial ? `${initial}'s workspace` : 'Personal workspace';

    const created = await this.database.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({ email, passwordHash })
        .onConflictDoNothing({ target: users.email })
        .returning({ id: users.id });
      if (!user) throw new TransactionConflict();

      // The singleton insert arbitrates concurrent requests even for different emails.
      // A losing transaction must also undo its newly inserted user.
      const [admin] = await tx
        .insert(instanceAdmin)
        .values({ userId: user.id })
        .onConflictDoNothing()
        .returning({ userId: instanceAdmin.userId });
      if (!admin) throw new TransactionConflict();
      await tx.insert(workspaces).values({ name, ownerUserId: user.id });
    });

    if (!created) throw new ConflictException();
    return { setupRequired: false };
  }
}
