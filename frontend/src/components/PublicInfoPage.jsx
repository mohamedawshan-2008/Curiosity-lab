import './PublicInfoPage.css'

const pages = {
  About: {
    eyebrow: 'ABOUT THE PROJECT',
    title: 'Curiosity starts with a question.',
    intro: 'Curiosity Lab is an independent educational project built to make learning easier to explore and understand.',
    sections: [
      ['What you can explore', 'The platform brings together an anatomy terminology dictionary, a structured learning library, study materials and a community space for sharing useful resources. What is available may change as the project grows.'],
      ['Our approach', 'We aim to make complex subjects more approachable, organise useful learning resources and encourage thoughtful questions. Content is reviewed and updated as the platform develops.'],
      ['A note about accuracy', 'Curiosity Lab is an independent learning resource, not a school, university, medical service or professional advisory service. Educational material is provided for general learning and should be checked against authoritative textbooks, course materials and qualified professionals where appropriate. Community contributions are supplied by their contributors and are not automatically endorsed by Curiosity Lab.']
    ]
  },
  Terms: {
    eyebrow: 'SITE POLICIES',
    title: 'Terms of Use',
    intro: 'These terms explain the basic rules for using Curiosity Lab.',
    sections: [
      ['Using the platform', 'You may use publicly available parts of Curiosity Lab for lawful personal learning. Do not attempt to disrupt the service, bypass access controls, interfere with other users, or use the platform to distribute unlawful, harmful or misleading material.'],
      ['Accounts and purchases', 'Google sign-in is required for certain actions, including purchases and community discussions. Keep your sign-in access secure and provide accurate information when completing a purchase. Prices, currencies, included content and access periods are shown before checkout. Payments are processed by PayHere. Curiosity Lab activates paid access only after the payment notification has been verified. Unless a specific offer clearly says otherwise, plan purchases are one-time payments and do not automatically renew.'],
      ['Digital content and access', 'Purchased access applies to the product or plan described at checkout and is subject to its stated duration and access rules. Do not copy, resell, redistribute or publicly republish paid materials without permission from the rights holder. Access may be suspended where a payment is reversed, refunded or charged back.'],
      ['Community contributions', 'You may submit content only if it is your own work or you have permission to share it. You remain responsible for the material and links you submit. Contributions may be reviewed, edited for presentation, hidden or removed under the community rules. Comments must be respectful and lawful.'],
      ['Educational disclaimer', 'Content is provided for general educational purposes. We do not guarantee that every item is complete, current or error-free, and the platform is not a substitute for formal instruction, medical advice or other professional advice. Verify important information using reliable sources.'],
      ['Availability and changes', 'Features and content may change as this independent project develops. We may temporarily suspend parts of the platform for maintenance, security or operational reasons.'],
      ['Contact and applicable rights', 'For questions or concerns, use the Feedback page. These terms do not limit any consumer rights that cannot lawfully be excluded under applicable law.']
    ]
  },
  Privacy: {
    eyebrow: 'SITE POLICIES',
    title: 'Privacy Notice',
    intro: 'This notice describes the information Curiosity Lab uses to provide its learning and community features.',
    sections: [
      ['Information you provide', 'If you sign in with Google, the platform receives basic account information made available through Google, such as your email address and profile name. If you send feedback, the message, selected topic, rating and any optional contact email you enter are submitted. If you comment or contribute, the display name, account details and content you submit are processed to operate the community.'],
      ['Purchases and payments', 'For checkout, billing details required by PayHere are sent to PayHere. Curiosity Lab stores transaction records such as the purchased item, amount, currency, payment status and provider reference so that purchases and access can be managed. Curiosity Lab does not ask you to enter or send your full card number or CVV to us.'],
      ['Anonymous ratings and browser storage', 'Community ratings can be submitted without signing in. The browser stores a random identifier so the platform can limit repeat ratings from the same browser profile. If you are signed in, your account is used to associate the rating with you. Clearing browser storage may affect this limit.'],
      ['Why information is used', 'Information is used to provide sign-in, deliver purchased access, display community discussions, review submissions, respond to feedback, protect the platform and maintain transaction records.'],
      ['Service providers', 'The platform relies on service providers to operate its features, including Supabase for database, authentication and file storage, Google for sign-in, PayHere for payment processing, and the website hosting provider. Those providers process information as needed to provide their services under their own terms and privacy notices.'],
      ['Retention and your choices', 'Information is kept for as long as reasonably needed to operate the platform, maintain security, resolve disputes and meet applicable obligations. You may avoid providing optional contact details when sending feedback. For a privacy question or request concerning information you submitted, contact the Curiosity Lab owner through the Feedback page.'],
      ['Security', 'Reasonable technical and organisational measures are used to protect platform data. No internet service can guarantee absolute security, so do not submit passwords, full payment-card details or other highly sensitive information through feedback or community forms.'],
      ['Changes to this notice', 'This notice may be updated when platform features or service providers change. The latest version will be published on this page.']
    ]
  },
  Refunds: {
    eyebrow: 'SITE POLICIES',
    title: 'Refund Policy',
    intro: 'This policy applies to digital learning products and access plans offered through Curiosity Lab.',
    sections: [
      ['Before you pay', 'Please review the product or plan description, price, currency, included resources and any access period shown at checkout. If something is unclear, send a question through the Feedback page before purchasing.'],
      ['Digital access', 'Paid access is normally enabled after PayHere confirms the transaction to our server. If you have paid but cannot access the item, first allow a short time for the payment notification to be processed, then contact us with the payment reference and the email used for the purchase. Do not send card numbers, CVV codes or banking passwords.'],
      ['Refund requests', 'If you believe you were charged twice, paid for an item that was not delivered, or experienced another payment problem, contact us through the Feedback page. Requests are reviewed individually using the transaction record and relevant details. Approved refunds are handled through the payment provider and may take additional time to appear in your account.'],
      ['Cancellations and legal rights', 'Unless an offer expressly states otherwise, access plans are one-time purchases and do not automatically renew. This policy does not remove any refund, cancellation or consumer rights that apply under applicable law or payment-provider rules.']
    ]
  }
}

function PublicInfoPage({ page = 'About', onNavigate }) {
  const content = pages[page] || pages.About
  return (
    <section className="public-info-page">
      <header className="public-info-hero">
        <span className="eyebrow">{content.eyebrow}</span>
        <h1>{content.title}</h1>
        <p>{content.intro}</p>
        <small>Last updated: 24 December 2026</small>
      </header>
      <div className="public-info-content">
        {content.sections.map(([heading, body]) => (
          <section className="public-info-section" key={heading}>
            <h2>{heading}</h2>
            <p>{body}</p>
          </section>
        ))}
      </div>
      <div className="public-info-contact">
        <div><strong>Need help?</strong><p>Send a question or report an issue through Curiosity Lab feedback.</p></div>
        <button className="primary-button" onClick={() => onNavigate('Feedback')}>Contact / Feedback →</button>
      </div>
    </section>
  )
}

export default PublicInfoPage
