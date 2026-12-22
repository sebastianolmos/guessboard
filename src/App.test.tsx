import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('App shell', () => {
  it('renders the Spanish GuessBoard purpose inside a main region', () => {
    render(<App />);

    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'GuessBoard' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^Crea tus propias hojas de personajes/i),
    ).toBeInTheDocument();
  });
});
