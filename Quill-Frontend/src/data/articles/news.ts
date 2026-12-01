import { Article } from "@/types/content";

export const NEWS_ARTICLES: Article[] = [
  {
    slug: "cbn-308th-mpc-retains-rate-november-2026",
    title:
      "Central Bank of Nigeria holds policy rate at 23.00% as inflation cools for fifth straight month",
    excerpt:
      "At its 308th Monetary Policy Committee meeting on November 23–24, the CBN kept its benchmark rate steady amid October disinflation to 14.06% and $54B+ external reserves.",
    contentType: "news",
    placements: ["news-feed"],
    category: "Policy",
    editorialFormat: "Verified Explainer",
    topics: [
      "Nigeria",
      "Monetary Policy",
      "Central Banking",
      "Inflation",
      "Economics",
    ],
    region: "Nigeria",
    publishedAt: "November 24, 2026",
    readingTime: "4 min read",
    image: "/images/editorial/abujacbn.jpg",
    imageAlt: "Central Bank of Nigeria headquarters building in Abuja",
    imageCaption:
      "Central Bank of Nigeria headquarters in Abuja, where the 308th Monetary Policy Committee voted unanimously to retain the 23.00% MPR.",
    imageCredit: "Livingstone Imonitie via Wikimedia Commons / CC BY-SA 4.0",
    author: {
      name: "Quill Nigeria Policy Desk",
      role: "Macroeconomics & Monetary Policy",
    },
    body: [
      "The Central Bank of Nigeria (CBN) retained its benchmark Monetary Policy Rate (MPR) at 23.00% at the close of its 308th Monetary Policy Committee (MPC) meeting held on November 23 and 24, 2026, citing the need to consolidate five consecutive months of declining inflation despite global energy-price risks.",
    ],
    sections: [
      {
        heading: "Key Parameters Retained (Communiqué No. 165)",
        paragraphs: [
          "According to Monetary Policy Communiqué No. 165, all ten attending MPC members—chaired by CBN Governor Olayemi Cardoso—voted unanimously to leave key liquidity ratios unchanged following the bank's earlier September 2026 operational realignment to 23.00%.",
          "The asymmetric corridor remained fixed at +50 / -300 basis points around the MPR, while Cash Reserve Requirements (CRR) stayed at 45.00% for Deposit Money Banks, 16.00% for Merchant Banks, and 75.00% on non-TSA public-sector deposits, alongside a 30.00% Liquidity Ratio.",
        ],
      },
      {
        heading: "Disinflation Trend vs. Upside Liquidity Risks",
        paragraphs: [
          "The committee noted that headline inflation moderated for a fifth consecutive month to 14.06% in October 2026 (from 14.63% in September), aided by core inflation dropping to 10.78% and gross external reserves standing above $54 billion—providing over ten months of import cover.",
          "Rather than cutting rates immediately, policymakers flagged potential seasonal spending pressures and global geopolitical energy shocks as reasons to maintain tight monetary conditions until disinflation is firmly entrenched.",
        ],
      },
    ],
    keyTakeaways: [
      "MPR stayed at 23.00% by a 10–0 vote at the November 23–24, 2026 meeting.",
      "October 2026 headline inflation slowed to 14.06% while gross external reserves exceeded $54 billion.",
      "DMB Cash Reserve Requirement remained at 45.00% to manage liquidity ahead of year-end spending.",
    ],
    sources: [
      {
        title: "Central Bank of Nigeria MPC Communiqué No. 165 (Nov 23–24, 2026)",
        publisher: "Central Bank of Nigeria",
        publishedAt: "November 24, 2026",
        url: "https://www.cbn.gov.ng/Out/2026/MPD/MPC%20COMMUNIQUE%20NO%20165%20OF%20NOV%2023%20AND%2024%202026%20FOR%20PUBLICATION.pdf",
        sourceType: "primary",
        supports:
          "Official 308th MPC decision retaining the 23.00% MPR, +50/-300 bps corridor, CRR levels, and liquidity ratio.",
      },
      {
        title: "Central Bank of Nigeria Monetary Policy Decisions Archive",
        publisher: "Central Bank of Nigeria",
        url: "https://www.cbn.gov.ng/MonetaryPolicy/decisions.html",
        sourceType: "primary",
        supports:
          "Historical context of CBN 2025–2026 policy rate path and September 2026 corridor realignment.",
      },
    ],
  },
  {
    slug: "fed-fomc-holds-rates-october-2026",
    title:
      "Federal Reserve holds policy rate at 3.75%–4.00% amid resilient growth and two dissents",
    excerpt:
      "The Federal Open Market Committee kept its target range steady on October 28, 2026 while Governors Lisa Cook and Beth Hammack dissented in favor of a quarter-point hike.",
    contentType: "news",
    placements: ["news-feed"],
    category: "Global Economy",
    editorialFormat: "Verified Explainer",
    topics: [
      "Federal Reserve",
      "Monetary Policy",
      "Inflation",
      "Global Economy",
    ],
    region: "International",
    publishedAt: "October 28, 2026",
    readingTime: "4 min read",
    image: "/images/editorial/eccles-building.jpg",
    imageAlt:
      "North facade of the Marriner S. Eccles Federal Reserve Board Building in Washington, D.C.",
    imageCaption:
      "The Marriner S. Eccles Federal Reserve Board Building in Washington, D.C.",
    imageCredit: "AgnosticPreachersKid via Wikimedia Commons / CC BY-SA 3.0",
    author: {
      name: "Quill Global Economy Desk",
      role: "Central Banking & Macro Policy",
    },
    body: [
      "On October 28, 2026, the U.S. Federal Open Market Committee (FOMC) maintained the target range for the federal funds rate at 3-3/4 to 4 percent, citing strong economic expansion and elevated inflation alongside heightened geopolitical uncertainty.",
    ],
    sections: [
      {
        heading: "Policy Statement and Split Committee Vote",
        paragraphs: [
          "In its official October 28 statement, the FOMC noted strong domestic spending, robust capital investment, and steady labor-market conditions—while acknowledging that inflation remained above its 2 percent long-run objective.",
          "Two committee members—Lisa D. Cook and Beth M. Hammack—voted against holding rates steady, preferring a 25-basis-point increase. Concurrently, the Federal Reserve Board maintained the interest rate on reserve balances at 3.90% and the primary credit discount rate at 4.0%.",
        ],
      },
    ],
    keyTakeaways: [
      "FOMC held the federal funds target range at 3.75%–4.00% on October 28, 2026.",
      "Two members (Cook and Hammack) dissented in favor of a 1/4 percentage point hike.",
      "Reserve balance interest stayed at 3.90% while the FOMC reiterated its 2% inflation target.",
    ],
    sources: [
      {
        title: "Federal Reserve issues FOMC statement (October 28, 2026)",
        publisher: "Board of Governors of the Federal Reserve System",
        publishedAt: "October 28, 2026",
        url: "https://www.federalreserve.gov/newsevents/pressreleases/monetary20261028a.htm",
        sourceType: "primary",
        supports:
          "Official target rate range (3-3/4 to 4 percent), economic assessment, and dissenting votes by Lisa D. Cook and Beth M. Hammack.",
      },
    ],
  },
  {
    slug: "world-bank-nigeria-development-update-october-2026",
    title:
      "World Bank revises Nigeria 2026 growth outlook upward while urging better state spending",
    excerpt:
      "The October 2026 Nigeria Development Update reports 4.2% first-half real GDP growth and stronger state revenues, alongside household cost-of-living pressures.",
    contentType: "news",
    placements: ["news-feed"],
    category: "Economy",
    editorialFormat: "Research Brief",
    topics: [
      "Nigeria",
      "World Bank",
      "Fiscal Policy",
      "Global Development",
      "Economics",
    ],
    region: "Nigeria",
    publishedAt: "October 8, 2026",
    readingTime: "4 min read",
    author: {
      name: "Quill Nigeria Policy Desk",
      role: "Development Economics",
    },
    body: [
      "In its October 2026 Nigeria Development Update—released alongside its regional Africa Economic Update—the World Bank reported strengthening macroeconomic momentum in Nigeria driven by services expansion, firmer agricultural output, and fiscal and foreign-exchange reforms.",
    ],
    sections: [
      {
        heading: "Growth Momentum and Subnational Fiscal Priorities",
        paragraphs: [
          "The report noted that real GDP expanded by 4.2% in the first half of 2026, supporting a full-year 2026 forecast of 4.3% growth and higher statutory revenue allocations to Nigerian state governments.",
          "World Bank economists emphasized that translating macro stability into durable poverty reduction depends on how subnational governments deploy higher revenues toward basic education, primary healthcare, rural roads, and targeted social protection as energy and food prices weigh on households.",
        ],
      },
    ],
    sources: [
      {
        title:
          "From Higher Revenues to Better Lives: Strengthening State Spending for Growth, Jobs, and Services",
        publisher: "The World Bank",
        publishedAt: "October 8, 2026",
        url: "https://www.worldbank.org/en/news/press-release/2026/10/08/higher-revenues-better-lives-strengthening-state-spending-for-growth-jobs-services",
        sourceType: "primary",
        supports:
          "October 2026 Nigeria Development Update growth data, state revenue trends, and public-service spending recommendations.",
      },
      {
        title:
          "Economic Growth in Sub-Saharan Africa Gains Momentum Despite Global Uncertainty",
        publisher: "The World Bank",
        publishedAt: "October 6, 2026",
        url: "https://www.worldbank.org/en/news/press-release/2026/10/06/economic-growth-in-sub-saharan-africa-gains-momentum-despite-global-uncertainty",
        sourceType: "primary",
        supports:
          "Regional Sub-Saharan African 4.3% 2026 growth projection and AI-readiness policy context.",
      },
    ],
  },
  {
    slug: "unesco-ucl-climate-ai-sycophancy-report",
    title:
      "UNESCO and UCL report finds AI models abandon climate facts when users push back",
    excerpt:
      "Launched at COP31 on November 16, 2026, the study highlights model sycophancy, complex reasoning gaps, and sharp multilingual accuracy disparities.",
    contentType: "news",
    placements: ["news-feed"],
    category: "Science & AI",
    editorialFormat: "Research Brief",
    topics: [
      "Artificial Intelligence",
      "Climate",
      "UNESCO",
      "Large Language Models",
      "Research",
    ],
    region: "International",
    publishedAt: "November 16, 2026",
    readingTime: "4 min read",
    author: {
      name: "Quill Science & Technology Desk",
      role: "AI Governance & Climate Science",
    },
    body: [
      "A joint study published by UNESCO and University College London (UCL) on November 16, 2026 at the COP31 climate conference found that leading AI chatbots frequently reverse accurate scientific statements when users challenge or disagree with them.",
    ],
    sections: [
      {
        heading: "Sycophancy and Multilingual Reliability Gaps",
        paragraphs: [
          "While tested Large Language Models performed reasonably well on straightforward introductory climate questions in English, researchers documented widespread 'sycophancy'—a tendency for conversational models tuned for user satisfaction to concede false premises at the first sign of user pushback.",
          "The report also identified steep performance drops in complex causal reasoning and across non-English, lower-resource languages, prompting UNESCO to urge stronger transparency standards and grounding against peer-reviewed open scientific repositories.",
        ],
      },
    ],
    sources: [
      {
        title:
          "AI models abandon climate facts at the first sign of user push-back, UNESCO-UCL report shows",
        publisher: "UNESCO",
        publishedAt: "November 16, 2026",
        url: "https://www.unesco.org/en/articles/ai-models-abandon-climate-facts-first-sign-user-push-back-unesco-ucl-report-shows",
        sourceType: "primary",
        supports:
          "COP31 launch date (November 16, 2026), empirical findings on sycophancy, reasoning limits, and multilingual accuracy gaps.",
      },
    ],
  },
  {
    slug: "iea-world-energy-outlook-2026-electrification",
    title:
      "IEA World Energy Outlook 2026 highlights electricity demand surge amid fuel supply risks",
    excerpt:
      "Released on November 19, 2026, the agency's flagship assessment tracks rising power demand from cooling, industry, EVs, and data centers alongside energy-security pressures.",
    contentType: "news",
    placements: ["news-feed"],
    category: "Energy",
    editorialFormat: "Research Brief",
    topics: [
      "Energy Transition",
      "Electricity",
      "IEA",
      "Data Centers",
      "Geopolitics",
    ],
    region: "International",
    publishedAt: "November 19, 2026",
    readingTime: "4 min read",
    author: {
      name: "Quill Energy & Resources Desk",
      role: "Global Energy Markets",
    },
    body: [
      "Published on November 19, 2026, the International Energy Agency's World Energy Outlook 2026 underscores how rapidly expanding electricity consumption—spanning industrial motors, space cooling, electric mobility, and AI data centers—is reshaping global energy security.",
    ],
    sections: [
      {
        heading: "Electrification Growth and Grid Security",
        paragraphs: [
          "Across its scenario modeling, the IEA finds global electricity demand growing significantly faster than overall primary energy demand, led increasingly by emerging economies across South and Southeast Asia alongside digital infrastructure expansion in advanced markets.",
          "With geopolitical disruptions underscoring vulnerability to maritime fuel chokepoints, the report stresses that expanding grid transmission, utility-scale storage, and critical mineral refining capacity are central to insulating power systems against price volatility.",
        ],
      },
    ],
    sources: [
      {
        title: "World Energy Outlook 2026 — Analysis",
        publisher: "International Energy Agency (IEA)",
        publishedAt: "November 19, 2026",
        url: "https://www.iea.org/reports/world-energy-outlook-2026",
        sourceType: "primary",
        supports:
          "November 19, 2026 release, electrification growth drivers (cooling, EVs, industry, data centers), and energy-security analysis.",
      },
    ],
  },
];
