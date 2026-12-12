import { BookOpen } from 'lucide-react';

// Plain-language answers about how this app works. Statements about the
// model describe what this project actually does. General health wording is
// kept cautious on purpose; add citations to your own sources in the report.
export const FAQ_SECTIONS = [
  {
    title: 'How the estimates work',
    items: [
      {
        q: 'How is my next period estimated?',
        a: [
          'The app starts with your own saved cycle lengths. A machine learning model, trained on a research dataset of real cycle records, then adjusts the estimate using your most recent cycles.',
          'The final estimate blends the model with your personal average, so your own history always has a say.',
        ],
      },
      {
        q: 'What is the date window?',
        a: [
          'Cycles rarely repeat to the exact day, so the app shows a window of likely dates as well as one date. The window comes from a second model that learned how far real cycles tend to land from the estimate.',
          'It is a range of likely dates, not a promise.',
        ],
      },
      {
        q: 'Why do the estimates change?',
        a: [
          'Each new cycle you record changes your average and your most recent cycle length, so the next estimate changes with it. More recorded cycles usually make the estimate more personal.',
        ],
      },
      {
        q: 'Which things does the model use?',
        a: [
          'The Prediction page lists what moved your estimate. In testing, the model relied mainly on your recent cycle lengths. Other details such as age, weight or period length did not measurably help, so the app does not list them as reasons.',
        ],
      },
    ],
  },
  {
    title: 'Accuracy and limits',
    items: [
      {
        q: 'How accurate is it?',
        a: [
          'On the Prediction page, record the real start date after your period begins. The accuracy card then shows how close the estimates were for you, using only the dates you recorded.',
          'The app does not show an accuracy figure until you have recorded results, because it cannot know them in advance.',
        ],
      },
      {
        q: 'What does "Cycle pattern" mean?',
        a: [
          'It is a simple check of your recent cycle lengths: Regular, Some variation, Irregular pattern, or Not enough data. It uses clear rules that you can see in the reasons listed.',
          'It is not a diagnosis. Cycles vary for many ordinary reasons, and only a doctor can say whether something needs attention.',
        ],
      },
      {
        q: 'Why is the phase called an estimate?',
        a: [
          'The cycle phase (Menstrual, Follicular, Ovulation, Luteal) is worked out from your typical cycle length and period length with a fixed rule. It is not a measurement of your hormones, and it is not machine learning.',
        ],
      },
      {
        q: 'Is this a medical tool?',
        a: [
          'No. Everything here is an estimate or a general suggestion. It cannot diagnose or treat anything and does not replace a doctor.',
        ],
      },
    ],
  },
  {
    title: 'Age groups',
    items: [
      {
        q: 'Does my age change the estimate?',
        a: [
          'The app checks whether age improved the model on its research data. For the age groups where there was enough data, your own average works as well as or better than an age-specific model, so it relies on your own cycles.',
          'The research dataset has no participants under 18 or over 45. For those ages the estimate is less certain, so the window is made wider and the app tells you so.',
        ],
      },
      {
        q: 'Why do the tips mention my age group?',
        a: [
          'Cycles can behave differently at different stages of life. The Recommendations page shows short general information for your age group. It is general information, not advice for you personally.',
        ],
      },
    ],
  },
  {
    title: 'Your data and privacy',
    items: [
      {
        q: 'Who can see my information?',
        a: [
          'Your records are tied to your account, and the server only returns records that belong to the account you are logged in to.',
        ],
      },
      {
        q: 'Can I get a copy of my data or delete it?',
        a: [
          'Yes. In Profile settings you can download your data as a file, or delete your account. Deleting removes your cycles, logs and predictions permanently.',
        ],
      },
      {
        q: 'Does the app learn from my data?',
        a: [
          'Your records are used to make your own estimates. The model itself was trained on a research dataset, and it is not retrained automatically from what you enter.',
        ],
      },
    ],
  },
  {
    title: 'When to talk to a doctor',
    items: [
      {
        q: 'When should I get advice?',
        a: [
          'Consider talking to a doctor or another qualified professional if you have very heavy bleeding, severe or worsening pain, periods that stop or change a lot, or anything that worries you. The app cannot judge this for you.',
        ],
      },
    ],
  },
];

export default function Learn() {
  return (
    <div className="page-stack">
      <header className="page-heading">
        <span className="eyebrow">LEARN</span>
        <h1>How CycleCare works</h1>
        <p>
          Answers to common questions about the estimates, their limits
          and your data.
        </p>
      </header>

      {FAQ_SECTIONS.map((section) => (
        <section className="card" key={section.title}>
          <span className="feature-icon">
            <BookOpen size={22} />
          </span>
          <h2>{section.title}</h2>

          {section.items.map((item) => (
            <details key={item.q} className="faq-item">
              <summary>{item.q}</summary>
              {item.a.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </details>
          ))}
        </section>
      ))}

      <p className="field-hint">
        This page is general information. It is not medical advice.
      </p>
    </div>
  );
}