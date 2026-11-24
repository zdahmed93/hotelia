import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LoginForm } from '@/components/login-form';

function setup(result: 'ok' | 'invalid' | 'rate-limited' | 'unreachable' = 'ok') {
  const onSubmit = vi.fn(async () => result);
  render(<LoginForm onSubmit={onSubmit} />);
  const user = userEvent.setup();
  const fill = async (email: string, password: string) => {
    if (email) await user.type(screen.getByLabelText('Adresse e-mail'), email);
    if (password) await user.type(screen.getByLabelText('Mot de passe'), password);
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));
  };
  return { onSubmit, fill };
}

describe('LoginForm', () => {
  it('submits the trimmed e-mail and the password', async () => {
    const { onSubmit, fill } = setup();
    await fill('  marc@hotelia.example ', 'secret');
    expect(onSubmit).toHaveBeenCalledWith('marc@hotelia.example', 'secret');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('validates in French before calling the API, errors linked to their fields', async () => {
    const { onSubmit, fill } = setup();
    await fill('not-an-email', '');
    expect(await screen.findByText('Adresse e-mail invalide')).toBeInTheDocument();
    expect(screen.getByText('Mot de passe requis')).toBeInTheDocument();
    expect(screen.getByLabelText('Adresse e-mail')).toHaveAccessibleDescription(
      'Adresse e-mail invalide',
    );
    expect(screen.getByLabelText('Mot de passe')).toHaveAccessibleDescription(
      'Mot de passe requis',
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('says "requise" for an empty e-mail and "invalide" for a malformed one', async () => {
    const { fill } = setup();
    await fill('', 'secret');
    expect(await screen.findByText('Adresse e-mail requise')).toBeInTheDocument();
    expect(screen.queryByText('Adresse e-mail invalide')).not.toBeInTheDocument();
  });

  it.each([
    ['invalid', 'E-mail ou mot de passe incorrect.'],
    ['rate-limited', 'Trop de tentatives. Réessayez dans une minute.'],
    ['unreachable', "Le serveur ne répond pas. Vérifiez que l'API est démarrée."],
  ] as const)('shows the %s error message', async (result, message) => {
    const { fill } = setup(result);
    await fill('marc@hotelia.example', 'wrong');
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });
});
