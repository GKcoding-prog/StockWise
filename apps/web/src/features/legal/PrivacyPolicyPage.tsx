import { ArrowLeft } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PRIVACY_POLICY_VERSION } from '@stockwise/shared';
import { chooseLanguage } from '@/lib/i18n';
import { PRIVACY_CONTACT, privacyPolicy, type PolicyBlock } from './privacy-content';

/** Renders `**bold**` and `code` inside a policy sentence. */
function rich(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`'))
      return (
        <code key={i} className="rounded bg-stone-100 px-1 py-0.5 text-[0.85em]">
          {part.slice(1, -1)}
        </code>
      );
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function Block({ block }: { block: PolicyBlock }) {
  if (typeof block === 'string') return <p>{rich(block)}</p>;
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {block.list.map((item, i) => (
        <li key={i}>{rich(item)}</li>
      ))}
    </ul>
  );
}

/** Public page: readable before signing up, and linked from registration and the profile. */
export function PrivacyPolicyPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'fr';
  const policy = privacyPolicy(lang, PRIVACY_CONTACT);

  return (
    <div className="min-h-dvh bg-stone-50">
      <header className="flex items-center justify-between border-b border-stone-200 bg-white px-4 py-3">
        <Link to="/" className="flex items-center gap-2">
          <img src="/favicon.svg" alt="" className="size-7" />
          <span className="font-semibold tracking-tight">StockWise</span>
        </Link>
        <button
          type="button"
          className="rounded-md px-2 py-1 text-sm text-stone-600 hover:bg-stone-100"
          onClick={() => chooseLanguage(lang === 'fr' ? 'en' : 'fr')}
        >
          {lang === 'fr' ? 'English' : 'Français'}
        </button>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-sm text-brand-800 hover:underline"
        >
          <ArrowLeft className="size-4" />
          {t('common:legal.back')}
        </Link>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">{policy.title}</h1>
        <p className="mt-2 text-sm text-stone-500">
          {policy.updated} · {t('common:legal.version', { version: PRIVACY_POLICY_VERSION })}
        </p>
        <p className="mt-6 leading-relaxed text-stone-700">{policy.intro}</p>

        <nav
          aria-label={t('common:legal.contents')}
          className="mt-8 rounded-xl border border-stone-200 bg-white p-5"
        >
          <p className="text-sm font-semibold">{t('common:legal.contents')}</p>
          <ol className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
            {policy.sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-brand-800 hover:underline">
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="mt-8 space-y-8">
          {policy.sections.map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-6">
              <h2 className="text-lg font-semibold">{s.title}</h2>
              <div className="mt-3 space-y-3 leading-relaxed text-stone-700">
                {s.blocks.map((b, i) => (
                  <Block key={i} block={b} />
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
