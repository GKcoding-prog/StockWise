import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from 'i18next';
import { MemoryRouter } from 'react-router';
import { RegisterPage } from './RegisterPage';

const signIn = vi.fn();
vi.mock('@/app/auth', () => ({ useAuth: () => ({ signIn }) }));

let bodies: unknown[];
beforeEach(async () => {
  await i18n.changeLanguage('fr');
  bodies = [];
  signIn.mockReset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit = {}) => {
      bodies.push(JSON.parse(String(init.body)));
      return Response.json({ accessToken: 't', user: { id: 'u1' } }, { status: 201 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

async function fillForm() {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <RegisterPage />
    </MemoryRouter>,
  );
  await user.type(screen.getByLabelText('Nom complet'), 'Klein Mugisha');
  await user.type(screen.getByLabelText('E-mail'), 'klein@example.test');
  await user.type(screen.getByLabelText('Mot de passe'), 'Un-mot-de-passe-solide-1');
  await user.type(screen.getByLabelText('Nom de l’entreprise'), 'Boutique Test');
  return user;
}

describe('RegisterPage privacy consent', () => {
  it('refuses to create the account until the privacy policy is accepted', async () => {
    const user = await fillForm();
    await user.click(screen.getByRole('button', { name: 'Créer mon compte' }));
    expect(
      await screen.findByText(
        'Vous devez accepter la politique de confidentialité pour créer un compte.',
      ),
    ).toBeInTheDocument();
    expect(bodies).toHaveLength(0);
  });

  it('sends the consent with the registration', async () => {
    const user = await fillForm();
    const link = screen.getByRole('link', { name: 'politique de confidentialité' });
    expect(link).toHaveAttribute('href', '/confidentialite');
    expect(link).toHaveAttribute('target', '_blank');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Créer mon compte' }));
    await vi.waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ acceptPrivacyPolicy: true, email: 'klein@example.test' });
    expect(signIn).toHaveBeenCalled();
  });
});
