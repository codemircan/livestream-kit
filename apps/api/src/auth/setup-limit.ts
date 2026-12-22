import type { IncomingMessage } from 'node:http';
import { performance } from 'node:perf_hooks';
import {
  HttpException,
  HttpStatus,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';

@Injectable()
export class SetupLimit implements CanActivate {
  // The endpoint-wide cap bounds both storage and the cost of scanning the window.
  private attempts: { address: string; time: number }[] = [];

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<IncomingMessage>();
    const address = request.socket.remoteAddress ?? 'unknown';
    const now = performance.now();
    this.attempts = this.attempts.filter(({ time }) => now - time < 60_000);
    if (
      this.attempts.length >= 60 ||
      this.attempts.filter((attempt) => attempt.address === address).length >= 5
    ) {
      throw new HttpException('Too Many Requests', HttpStatus.TOO_MANY_REQUESTS);
    }
    this.attempts.push({ address, time: now });
    return true;
  }
}
