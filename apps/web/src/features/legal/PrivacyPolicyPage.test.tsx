import { render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { MemoryRouter } from 'react-router';
import { PRIVACY_POLICY_VERSION } from '@stockwise/shared';
import { PrivacyPolicyPage } from './PrivacyPolicyPage';
import { PRIVACY_CONTACT, privacyPolicy } from './privacy-content';

function show() {
  return render(
    <MemoryRouter>
      <PrivacyPolicyPage />
    </MemoryRouter>,
  );
}

afterEach(() => i18n.changeLanguage('fr'));

describe('PrivacyPolicyPage', () => {
  it('states the facts users must know, in French', async () => {
    await i18n.changeLanguage('fr');
    const { container } = show();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Politique de confidentialité',
    );
    const text = container.textContent ?? '';
    expect(text).toContain(`version ${PRIVACY_POLICY_VERSION}`);
    expect(text).toContain('aux États-Unis');
    expect(text).toContain('hors du Burundi');
    expect(text).toContain('loi n°1/03 du 10 mars 2026');
    expect(text).toContain('sw_refresh');
    expect(text).toContain(PRIVACY_CONTACT);
    // Every section is reachable from the table of contents.
    for (const s of privacyPolicy('fr', PRIVACY_CONTACT).sections) {
      expect(container.querySelector(`#${s.id}`)).not.toBeNull();
      expect(screen.getByRole('link', { name: s.title })).toHaveAttribute('href', `#${s.id}`);
    }
  });

  it('switches to English with the same sections', async () => {
    await i18n.changeLanguage('en');
    show();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Privacy policy');
    expect(screen.getByText(/outside Burundi/)).toBeInTheDocument();
    const fr = privacyPolicy('fr', 'x').sections.map((s) => s.id);
    const en = privacyPolicy('en', 'x').sections.map((s) => s.id);
    expect(en).toEqual(fr);
  });
});
