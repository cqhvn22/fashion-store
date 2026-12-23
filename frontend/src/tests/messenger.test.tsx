import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { MessengerProvider, MessengerLink } from '../features/chat/Messenger';
import { messengerKey, pageFromInput } from '../services/messenger';

it('accepts Page URLs, username and profile IDs only', () => {
  for (const value of ['https://www.facebook.com/fashionhubdemo/', '@fashionhubdemo', 'm.me/fashionhubdemo']) {
    expect(pageFromInput(value)).toBe('fashionhubdemo');
  }
  expect(pageFromInput('https://facebook.com/profile.php?id=1234567')).toBe('1234567');
  for (const value of ['https://facebook.com.bad.test/abcd', 'https://m.me/a/b', 'javascript:alert(1)', '../']) {
    expect(pageFromInput(value)).toBe('');
  }
});

function view(enabled: boolean) {
  const client = new QueryClient();
  client.setQueryData(messengerKey, { enabled, page: 'fashionhubdemo' });
  render(<QueryClientProvider client={client}><MessengerProvider>
    <MessengerLink /><MessengerLink productSlug="ao-polo" /><MessengerLink orderCode="FH-123" />
  </MessengerProvider></QueryClientProvider>);
}

it('keeps order and product data out of Messenger links', () => {
  view(true);
  expect(screen.getAllByRole('link')).toHaveLength(3);
  for (const link of screen.getAllByRole('link')) expect(link).toHaveAttribute('href', 'https://m.me/fashionhubdemo');
  expect(screen.getAllByRole('button')).toHaveLength(2);
});

it('hides all entry points when disabled', () => {
  view(false);
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
});
