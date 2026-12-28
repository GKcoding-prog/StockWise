/**
 * Text of the privacy policy shown at /confidentialite. Every statement here describes what
 * the code actually does: when the data model, hosting or retention changes, update this
 * text and bump PRIVACY_POLICY_VERSION in @stockwise/shared.
 */

/** Where people send privacy requests. Set VITE_PRIVACY_CONTACT_EMAIL at build time to change it. */
export const PRIVACY_CONTACT: string =
  import.meta.env.VITE_PRIVACY_CONTACT_EMAIL || 'guyklein338@gmail.com';

/** A block is a paragraph or a bullet list. `**bold**` is rendered in bold. */
export type PolicyBlock = string | { list: string[] };
export interface PolicySection {
  id: string;
  title: string;
  blocks: PolicyBlock[];
}
export interface PolicyText {
  title: string;
  updated: string;
  intro: string;
  sections: PolicySection[];
}

export function privacyPolicy(lang: 'fr' | 'en', contact: string): PolicyText {
  return lang === 'en' ? en(contact) : fr(contact);
}

function fr(contact: string): PolicyText {
  return {
    title: 'Politique de confidentialité',
    updated: 'Dernière mise à jour : 28 décembre 2026',
    intro:
      'Cette politique explique quelles données personnelles StockWise traite, pourquoi, où elles sont conservées, combien de temps, et quels sont vos droits. Elle s’applique à l’application web StockWise et à son API.',
    sections: [
      {
        id: 'responsable',
        title: '1. Qui sommes-nous ?',
        blocks: [
          `StockWise est une application web de gestion de stock et d’aide à la décision destinée aux petites et moyennes entreprises. Elle est éditée par **Klein de Guy MUGISHA** et **Gloria MUHIMPUNDU**, à Gitega (Burundi). Pour toute question sur vos données : **${contact}**.`,
          'Nos rôles ne sont pas les mêmes selon les données :',
          {
            list: [
              '**Les données de votre compte** (nom, e-mail, mot de passe…) : StockWise est le **responsable du traitement**.',
              '**Les données que votre entreprise enregistre** dans StockWise (fournisseurs, clients, ventes, membres de l’équipe…) : votre entreprise en est le **responsable du traitement**, et StockWise agit comme **sous-traitant**. Nous les traitons uniquement pour fournir le service à votre entreprise, jamais pour notre propre compte.',
            ],
          },
        ],
      },
      {
        id: 'donnees',
        title: '2. Les données que nous traitons',
        blocks: [
          {
            list: [
              '**Compte utilisateur** : nom complet, adresse e-mail, numéro de téléphone (facultatif), langue préférée, date de dernière connexion, et la date et la version de la politique de confidentialité acceptée. Votre mot de passe n’est jamais conservé en clair : nous n’en gardons qu’une empreinte calculée avec l’algorithme argon2id.',
              '**Entreprise** : nom, adresse, téléphone et e-mail de l’entreprise, devise, fuseau horaire et paramètres.',
              '**Données de gestion** saisies par l’entreprise : produits, catégories, fournisseurs (nom, personne de contact, téléphone, e-mail, adresse), bons de commande, réceptions, ventes et retours (dont, si le vendeur les saisit, le nom et le téléphone du client), mouvements de stock et rapports.',
              '**Équipe** : rôle et statut de chaque membre, et auteur de chaque opération enregistrée.',
              '**Données techniques et de sécurité** : adresse IP et type de navigateur lors de la connexion et des actions importantes, enregistrés dans l’historique des sessions et le journal d’audit ; adresse e-mail saisie lors des tentatives de connexion échouées.',
            ],
          },
          'Nous ne collectons pas votre position, vos contacts, vos photos ni les données de votre téléphone. StockWise n’encaisse aucun paiement en ligne et ne traite donc aucune carte bancaire. Nous n’utilisons aucun outil de publicité ou de mesure d’audience.',
        ],
      },
      {
        id: 'finalites',
        title: '3. Pourquoi nous les utilisons',
        blocks: [
          {
            list: [
              '**Fournir le service** : créer et gérer votre compte et celui de votre entreprise, enregistrer les opérations, calculer le stock, sa valeur, les recommandations de réapprovisionnement et les rapports.',
              '**Protéger les comptes et les données** : authentification, verrouillage après des tentatives de connexion répétées, contrôle des permissions, journal d’audit des actions importantes.',
              '**Respecter nos obligations légales**, lorsqu’une loi nous impose de conserver ou de communiquer certaines informations.',
            ],
          },
          'Ces traitements reposent sur votre **consentement**, donné en acceptant cette politique lors de l’inscription, et sur la nécessité de fournir le service que vous avez demandé. Nous n’envoyons pas de messages publicitaires et nous ne vendons ni ne louons aucune donnée.',
        ],
      },
      {
        id: 'decisions',
        title: '4. Décisions automatisées',
        blocks: [
          'StockWise calcule des recommandations de réapprovisionnement et signale les produits en stock bas. Ces calculs portent sur des produits, pas sur des personnes, et ne sont que des **suggestions** : chaque recommandation est expliquée, et c’est toujours une personne de votre entreprise qui décide de commander. Aucune décision produisant des effets juridiques à votre égard n’est prise de manière automatisée.',
        ],
      },
      {
        id: 'destinataires',
        title: '5. Qui peut voir vos données',
        blocks: [
          {
            list: [
              '**Les membres de votre entreprise**, selon leur rôle : par exemple, un employé ne voit ni les prix d’achat ni les ventes des autres vendeurs.',
              '**Nos prestataires d’hébergement**, qui stockent et font fonctionner l’application pour notre compte : Netlify (interface web), Render (serveur de l’API) et Neon (base de données, hébergée chez Amazon Web Services). Ils n’utilisent pas vos données pour leurs propres besoins.',
              '**Les autorités**, uniquement lorsque la loi nous y oblige.',
            ],
          },
          'Les données de chaque entreprise sont isolées : aucune autre entreprise utilisant StockWise ne peut y accéder. Cette isolation est vérifiée par des tests automatisés à chaque modification de l’application.',
        ],
      },
      {
        id: 'transferts',
        title: '6. Où sont conservées les données',
        blocks: [
          'La base de données et le serveur de l’API sont hébergés **aux États-Unis** (région de l’Ohio, AWS us-east-2), et l’interface web est distribuée par le réseau de Netlify. Vos données sont donc transférées et conservées **hors du Burundi**.',
          'Toutes les communications entre votre appareil, le serveur et la base de données sont chiffrées (HTTPS et TLS). Si l’hébergement change de région, cette politique sera mise à jour avant le déplacement des données.',
        ],
      },
      {
        id: 'conservation',
        title: '7. Combien de temps nous les gardons',
        blocks: [
          {
            list: [
              '**Compte et données de l’entreprise** : tant que le compte est actif. Si vous demandez la suppression de votre compte ou de votre entreprise, les données sont supprimées dans un délai de **30 jours**, sauf celles qu’une loi nous oblige à conserver.',
              '**Historique des mouvements de stock et journal d’audit** : conservés tant que l’entreprise existe dans StockWise. Ils ne peuvent pas être modifiés, car ils servent de preuve des opérations effectuées.',
              '**Sessions de connexion** : une session expire au bout de **14 jours** sans renouvellement. Vous pouvez à tout moment vous déconnecter de tous vos appareils depuis « Mon profil ».',
              '**Sauvegardes techniques** de l’hébergeur : effacées automatiquement selon son propre cycle de conservation.',
            ],
          },
        ],
      },
      {
        id: 'securite',
        title: '8. Sécurité',
        blocks: [
          'Nous protégeons vos données par des mesures techniques adaptées, notamment :',
          {
            list: [
              'mots de passe stockés uniquement sous forme d’empreinte argon2id, et refus des mots de passe trop courants ;',
              'connexions chiffrées (HTTPS) et jetons d’accès valables 15 minutes ;',
              'verrouillage temporaire d’un compte après 10 tentatives de connexion échouées ;',
              'permissions vérifiées par le serveur à chaque requête, et isolation des données entre entreprises ;',
              'journal des mouvements et journal d’audit impossibles à modifier ;',
              'possibilité de couper immédiatement l’accès de tous vos appareils, par exemple après la perte d’un téléphone.',
            ],
          },
          'Aucun système n’est infaillible. En cas de violation de données susceptible de vous concerner, nous vous en informerons, ainsi que l’autorité compétente lorsque la loi l’exige.',
        ],
      },
      {
        id: 'cookies',
        title: '9. Cookies et stockage local',
        blocks: [
          {
            list: [
              '**Un seul cookie**, `sw_refresh`, strictement nécessaire : il vous garde connecté. Il est inaccessible aux scripts de la page (httpOnly), envoyé uniquement aux adresses de connexion de l’API, et expire au bout de 14 jours.',
              '**Le stockage local du navigateur** retient votre choix de langue (`sw.lang`).',
            ],
          },
          'StockWise n’utilise aucun cookie publicitaire ni de mesure d’audience. C’est pourquoi aucune bannière de consentement aux cookies ne vous est présentée.',
        ],
      },
      {
        id: 'droits',
        title: '10. Vos droits',
        blocks: [
          'Conformément à la loi n°1/03 du 10 mars 2026 portant protection des données à caractère personnel, vous disposez notamment des droits suivants :',
          {
            list: [
              '**Information** : savoir quelles données sont traitées et pourquoi (c’est l’objet de cette page).',
              '**Accès** : obtenir une copie des données qui vous concernent.',
              '**Rectification** : corriger des données inexactes. Votre nom, votre téléphone et votre langue se modifient directement dans « Mon profil ».',
              '**Suppression** : demander l’effacement de vos données.',
              '**Opposition et retrait du consentement** : vous opposer à un traitement ou retirer votre consentement, ce qui entraîne la fermeture de votre compte.',
            ],
          },
          `Pour exercer ces droits, écrivez à **${contact}**. Nous répondons dans un délai de 30 jours et pouvons vous demander de confirmer votre identité. Si vos données ont été enregistrées par une entreprise qui utilise StockWise (par exemple votre nom sur une vente), adressez-vous d’abord à cette entreprise : nous l’aiderons à répondre à votre demande.`,
          'Vous pouvez également introduire une réclamation auprès de l’autorité de protection des données à caractère personnel prévue par la loi.',
        ],
      },
      {
        id: 'mineurs',
        title: '11. Mineurs',
        blocks: [
          'StockWise est un outil professionnel destiné aux entreprises. Il n’est pas destiné aux personnes de moins de 18 ans.',
        ],
      },
      {
        id: 'modifications',
        title: '12. Modifications de cette politique',
        blocks: [
          'La date de dernière mise à jour figure en haut de cette page. En cas de modification importante, nous vous en informerons dans l’application. La version que vous avez acceptée lors de votre inscription est enregistrée avec votre compte.',
        ],
      },
      {
        id: 'contact',
        title: '13. Nous contacter',
        blocks: [`Pour toute question sur cette politique ou sur vos données : **${contact}**.`],
      },
    ],
  };
}

function en(contact: string): PolicyText {
  return {
    title: 'Privacy policy',
    updated: 'Last updated: 28 December 2026',
    intro:
      'This policy explains what personal data StockWise processes, why, where it is stored, for how long, and what your rights are. It applies to the StockWise web application and its API.',
    sections: [
      {
        id: 'responsable',
        title: '1. Who we are',
        blocks: [
          `StockWise is a web application for stock management and decision support for small and medium-sized businesses. It is published by **Klein de Guy MUGISHA** and **Gloria MUHIMPUNDU** in Gitega, Burundi. For any question about your data: **${contact}**.`,
          'Our role depends on the data:',
          {
            list: [
              '**Your account data** (name, email, password…): StockWise is the **controller**.',
              '**Data your business records** in StockWise (suppliers, customers, sales, team members…): your business is the **controller**, and StockWise acts as a **processor**. We process it only to provide the service to your business, never for our own purposes.',
            ],
          },
        ],
      },
      {
        id: 'donnees',
        title: '2. The data we process',
        blocks: [
          {
            list: [
              '**User account**: full name, email address, phone number (optional), preferred language, last sign-in date, and the date and version of the privacy policy you accepted. Your password is never stored in plain text: we only keep a hash computed with the argon2id algorithm.',
              '**Business**: the business’s name, address, phone and email, currency, time zone and settings.',
              '**Operational data** entered by the business: products, categories, suppliers (name, contact person, phone, email, address), purchase orders, receipts, sales and returns (including, if the seller enters them, the customer’s name and phone), stock movements and reports.',
              '**Team**: each member’s role and status, and who recorded each operation.',
              '**Technical and security data**: IP address and browser type at sign-in and for important actions, recorded in the session history and the audit log; the email address entered in failed sign-in attempts.',
            ],
          },
          'We do not collect your location, contacts, photos or other data from your phone. StockWise takes no online payments, so it processes no card data. We use no advertising or analytics tools.',
        ],
      },
      {
        id: 'finalites',
        title: '3. Why we use it',
        blocks: [
          {
            list: [
              '**To provide the service**: create and manage your account and your business, record operations, and calculate stock, its value, reorder recommendations and reports.',
              '**To protect accounts and data**: authentication, a temporary lock after repeated failed sign-ins, permission checks, and an audit log of important actions.',
              '**To meet legal obligations**, when a law requires us to keep or disclose certain information.',
            ],
          },
          'This processing relies on your **consent**, given by accepting this policy when you register, and on the need to provide the service you asked for. We send no marketing messages and we never sell or rent any data.',
        ],
      },
      {
        id: 'decisions',
        title: '4. Automated decisions',
        blocks: [
          'StockWise calculates reorder recommendations and flags products that are low on stock. These calculations are about products, not people, and they are only **suggestions**: every recommendation is explained, and a person in your business always decides whether to order. No decision with legal effects on you is made automatically.',
        ],
      },
      {
        id: 'destinataires',
        title: '5. Who can see your data',
        blocks: [
          {
            list: [
              '**Members of your business**, according to their role: for example, an employee cannot see purchase costs or other sellers’ sales.',
              '**Our hosting providers**, who store and run the application on our behalf: Netlify (web interface), Render (API server) and Neon (database, hosted on Amazon Web Services). They do not use your data for their own purposes.',
              '**Authorities**, only when the law requires it.',
            ],
          },
          'Each business’s data is kept separate: no other business using StockWise can access it. This separation is checked by automated tests every time the application changes.',
        ],
      },
      {
        id: 'transferts',
        title: '6. Where the data is stored',
        blocks: [
          'The database and the API server are hosted **in the United States** (Ohio region, AWS us-east-2), and the web interface is served by Netlify’s network. Your data is therefore transferred and stored **outside Burundi**.',
          'All communication between your device, the server and the database is encrypted (HTTPS and TLS). If the hosting region changes, this policy will be updated before the data is moved.',
        ],
      },
      {
        id: 'conservation',
        title: '7. How long we keep it',
        blocks: [
          {
            list: [
              '**Account and business data**: as long as the account is active. If you ask us to delete your account or your business, the data is deleted within **30 days**, except what a law requires us to keep.',
              '**Stock movement history and audit log**: kept as long as the business exists in StockWise. They cannot be modified, because they are the record of the operations carried out.',
              '**Sign-in sessions**: a session expires after **14 days** without renewal. You can sign out of all your devices at any time from “My profile”.',
              '**Technical backups** made by the host: deleted automatically according to its own retention cycle.',
            ],
          },
        ],
      },
      {
        id: 'securite',
        title: '8. Security',
        blocks: [
          'We protect your data with appropriate technical measures, including:',
          {
            list: [
              'passwords stored only as argon2id hashes, with very common passwords refused;',
              'encrypted connections (HTTPS) and access tokens valid for 15 minutes;',
              'a temporary lock on an account after 10 failed sign-in attempts;',
              'permissions checked by the server on every request, and data kept separate between businesses;',
              'a stock movement log and an audit log that cannot be modified;',
              'the option to cut off access from all your devices at once, for example after losing a phone.',
            ],
          },
          'No system is perfect. If a data breach is likely to affect you, we will inform you, and the competent authority where the law requires it.',
        ],
      },
      {
        id: 'cookies',
        title: '9. Cookies and local storage',
        blocks: [
          {
            list: [
              '**A single cookie**, `sw_refresh`, which is strictly necessary: it keeps you signed in. Page scripts cannot read it (httpOnly), it is sent only to the API’s sign-in addresses, and it expires after 14 days.',
              '**The browser’s local storage** remembers your language choice (`sw.lang`).',
            ],
          },
          'StockWise uses no advertising or analytics cookies. That is why no cookie consent banner is shown to you.',
        ],
      },
      {
        id: 'droits',
        title: '10. Your rights',
        blocks: [
          'Under Burundi’s Law No. 1/03 of 10 March 2026 on the protection of personal data, you have in particular the following rights:',
          {
            list: [
              '**Information**: to know what data is processed and why (that is the purpose of this page).',
              '**Access**: to obtain a copy of the data about you.',
              '**Rectification**: to correct inaccurate data. You can change your name, phone and language yourself in “My profile”.',
              '**Erasure**: to ask for your data to be deleted.',
              '**Objection and withdrawal of consent**: to object to processing or withdraw your consent, which means closing your account.',
            ],
          },
          `To exercise these rights, write to **${contact}**. We reply within 30 days and may ask you to confirm your identity. If your data was recorded by a business that uses StockWise (for example your name on a sale), contact that business first: we will help it answer your request.`,
          'You can also lodge a complaint with the personal data protection authority provided for by the law.',
        ],
      },
      {
        id: 'mineurs',
        title: '11. Minors',
        blocks: [
          'StockWise is a professional tool for businesses. It is not intended for people under 18.',
        ],
      },
      {
        id: 'modifications',
        title: '12. Changes to this policy',
        blocks: [
          'The date of the last update is shown at the top of this page. If we make an important change, we will tell you in the application. The version you accepted when you registered is recorded with your account.',
        ],
      },
      {
        id: 'contact',
        title: '13. Contact us',
        blocks: [`For any question about this policy or your data: **${contact}**.`],
      },
    ],
  };
}
