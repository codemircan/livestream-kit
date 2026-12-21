import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import { App } from '../src/App';

it('renders the empty Dashboard before API health is known', () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(html).toMatch(/<h1[^>]*>Dashboard<\/h1>/);
  expect(html).toContain('Welcome to Livestream-Kit');
  expect(html).toContain('Your dashboard is empty');
  expect(html).toContain('Checking API');
  expect(html).not.toContain('API connected');
  expect(html).toContain('Dark theme');
});
