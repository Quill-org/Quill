import { Article } from "@/types/content";

export const GUIDES_ARTICLES: Article[] = [
  {
    slug: "open-source-licenses-mit-apache-gpl-explained",
    title:
      "Open-Source Software Licenses Explained: Comparing MIT, Apache 2.0, and GPL",
    excerpt:
      "How the Open Source Definition distinguishes permissive licenses from strong copyleft—and what patent grants and distribution triggers mean for builders.",
    contentType: "guide",
    placements: ["guides-index"],
    category: "Technology",
    editorialFormat: "Verified Explainer",
    topics: [
      "Open Source",
      "Software Licensing",
      "Software Ecosystems",
      "Technology",
    ],
    publishedAt: "November 22, 2026",
    readingTime: "6 min read",
    author: {
      name: "Quill Reference Desk",
      role: "Software & Digital Infrastructure",
    },
    body: [
      "Choosing an open-source license determines whether downstream organizations can incorporate your code into closed proprietary products, how patent claims are handled, and what obligations apply when modified code is distributed.",
    ],
    sections: [
      {
        heading: "1. The Open Source Definition and Permissive Licenses",
        paragraphs: [
          "Maintained by the Open Source Initiative (OSI), the Open Source Definition requires that compliant licenses allow free redistribution, access to source code, derived works, and non-discrimination across users or commercial fields.",
          "Under permissive licenses such as the MIT License, users may copy, modify, sell, and combine code inside proprietary software provided the original copyright and permission notice are preserved. The Apache License 2.0 preserves that permissive model while adding an explicit contributor patent grant, patent-retaliation termination, and requirements to carry forward NOTICE attributions and mark modified files.",
        ],
      },
      {
        heading: "2. Strong Copyleft Under the GNU General Public License (GPL)",
        paragraphs: [
          "By contrast, strong copyleft licenses such as GNU GPLv2 and GPLv3 require that if you distribute software combining or modifying GPL-licensed code, the entire distributed work must remain licensed under the GPL with complete corresponding source code made available to recipients.",
          "While commercial sale of GPL software is explicitly permitted, the copyleft reciprocity clause prevents converting shared commons code into closed-source proprietary binaries—making the choice between MIT/Apache and GPL a foundational strategic decision for maintainers and enterprises.",
        ],
      },
    ],
    keyTakeaways: [
      "MIT and Apache 2.0 allow commercial and proprietary reuse if copyright notices (and Apache NOTICE/change notes) are preserved.",
      "Apache 2.0 includes an explicit patent grant and patent-litigation termination clause absent in MIT.",
      "GNU GPL enforces strong copyleft: distributed derivative works must disclose source under the same GPL terms.",
    ],
    sources: [
      {
        title: "OSI-Approved Licenses & Open Source Definition",
        publisher: "Open Source Initiative",
        url: "https://opensource.org/licenses",
        sourceType: "primary",
        supports:
          "Official definitions and legal texts for MIT, Apache License 2.0, and GNU GPL.",
      },
    ],
  },
  {
    slug: "preprints-peer-review-open-access-publishing",
    title:
      "Preprints, Peer Review, and Open Access: How Scientific Publishing Works",
    excerpt:
      "Understanding the difference between screened preprints on arXiv and bioRxiv, formal journal peer review, and public archives such as PubMed Central.",
    contentType: "guide",
    placements: ["guides-index"],
    category: "Science",
    editorialFormat: "Verified Explainer",
    topics: [
      "Peer Review",
      "Open Science",
      "Preprints",
      "Research",
      "Publishing",
    ],
    publishedAt: "November 18, 2026",
    readingTime: "6 min read",
    author: {
      name: "Quill Reference Desk",
      role: "Science & Research Literacy",
    },
    body: [
      "During public-health emergencies and fast-moving AI breakthroughs, news coverage often cites 'preprints' alongside peer-reviewed journal studies. Knowing what separates those stages helps readers gauge how strongly a scientific claim has been vetted.",
    ],
    sections: [
      {
        heading: "1. Preprints: Rapid Screening Without Peer Review",
        paragraphs: [
          "Preprint servers—including arXiv (established in 1991 for physics, mathematics, and computer science) and bioRxiv/medRxiv (for life sciences and clinical medicine)—allow researchers to post full manuscripts immediately with a permanent Digital Object Identifier (DOI) prior to formal journal review.",
          "Preprints undergo basic moderation checks for plagiarism, scope, and biohazard or ethical screening, not independent methodological refereeing. Because preprints cannot be silently deleted once posted, they preserve discovery priority and invite rapid scientific critique—while remaining preliminary until certified by peer review.",
        ],
      },
      {
        heading: "2. Formal Peer Review and PubMed Central",
        paragraphs: [
          "In journal peer review, independent editors send submitted manuscripts to domain referees who audit statistical assumptions, experimental controls, and reproducibility before recommending rejection, revision, or acceptance.",
          "To prevent publicly funded findings from staying locked behind subscription paywalls, funders such as the U.S. National Institutes of Health (NIH) require accepted manuscripts to be deposited in PubMed Central (PMC). Through the NIH Preprint Pilot, PMC also indexes eligible NIH-supported preprints with explicit non-peer-reviewed labels so readers can clearly distinguish early drafts from validated articles.",
        ],
      },
    ],
    keyTakeaways: [
      "Preprints on arXiv or bioRxiv carry permanent DOIs and rapid community visibility, but have not passed independent peer review.",
      "Journal peer review audits study design and evidence prior to formal certification.",
      "Public repositories like PubMed Central separate validated manuscripts from labeled NIH-funded preprints.",
    ],
    sources: [
      {
        title: "NIH Preprint Pilot — PubMed Central Overview",
        publisher: "National Library of Medicine / National Institutes of Health",
        url: "https://pmc.ncbi.nlm.nih.gov/about/nihpreprints/",
        sourceType: "primary",
        supports:
          "How NIH PubMed Central indexes preprints separately from peer-reviewed journal manuscripts and enforces open-access compliance.",
      },
    ],
  },
  {
    slug: "how-central-bank-policy-rates-transmit-to-inflation",
    title:
      "How Central Bank Policy Rates Work: Corridors, Reserves, and Inflation Transmission",
    excerpt:
      "A practical breakdown of how benchmark rate decisions at institutions like the Federal Reserve and Central Bank of Nigeria affect credit, exchange rates, and prices.",
    contentType: "guide",
    placements: ["guides-index"],
    category: "Economics",
    editorialFormat: "Financial Breakdown",
    topics: [
      "Central Banking",
      "Monetary Policy",
      "Inflation",
      "Economics",
      "Nigeria",
    ],
    publishedAt: "November 14, 2026",
    readingTime: "6 min read",
    author: {
      name: "Quill Reference Desk",
      role: "Macroeconomics & Financial Literacy",
    },
    body: [
      "When central banks announce a change in their benchmark policy rate—whether the Federal Reserve's federal funds target range or the Central Bank of Nigeria's Monetary Policy Rate—they are not setting mortgage or business loan rates directly. Instead, they steer the overnight cost of bank reserves.",
    ],
    sections: [
      {
        heading: "1. Corridors, Floor Systems, and Reserve Requirements",
        paragraphs: [
          "Modern central banks manage short-term money-market rates using standing lending and deposit corridors (or administered floor rates such as Interest on Reserve Balances). Banks short on overnight cash borrow at the upper ceiling, while banks with surplus liquidity earn the deposit rate at the lower floor.",
          "In emerging-market banking systems with high liquidity swings, central banks such as the CBN also adjust Cash Reserve Requirements (CRR)—the percentage of customer deposits banks must lock up interest-free at the central bank—to directly constrain how much credit commercial banks can extend.",
        ],
      },
      {
        heading: "2. Transmission Channels and Policy Lags",
        paragraphs: [
          "Higher policy rates cool inflation through three main channels: raising borrowing costs for firms and households, strengthening domestic currency attractiveness (which helps restrain imported goods inflation), and anchoring public inflation expectations.",
          "Because commercial loan contracts, wage negotiations, and supply-chain prices adjust gradually, monetary policy decisions typically take several quarters to reach peak effect—and central banks cannot single-handedly offset sudden supply shocks from energy disruptions or harvests without risking sharper output slowdowns.",
        ],
      },
    ],
    keyTakeaways: [
      "Benchmark rates operate through overnight interbank corridors, reserve interest, and Cash Reserve Requirements.",
      "Monetary tightening slows inflation via credit costs, exchange-rate stability, and inflation expectations with multi-quarter lags.",
      "Central banks balance demand-side inflation control against external supply shocks.",
    ],
    sources: [
      {
        title: "Federal Reserve Issues FOMC Statement & Implementation Note",
        publisher: "Board of Governors of the Federal Reserve System",
        publishedAt: "October 28, 2026",
        url: "https://www.federalreserve.gov/newsevents/pressreleases/monetary20261028a.htm",
        sourceType: "primary",
        supports:
          "How federal funds target ranges, reserve balance rates, and discount rates anchor U.S. monetary implementation.",
      },
      {
        title: "Central Bank of Nigeria Monetary Policy Decisions",
        publisher: "Central Bank of Nigeria",
        url: "https://www.cbn.gov.ng/MonetaryPolicy/decisions.html",
        sourceType: "primary",
        supports:
          "Use of MPR, asymmetric standing facility corridors, and CRR ratios in Nigerian monetary transmission.",
      },
    ],
  },
  {
    slug: "how-antitrust-law-evaluates-platform-monopolies",
    title:
      "How Antitrust Law Evaluates Platform Monopolies: Market Power, Tying, and Remedies",
    excerpt:
      "From the 1998 Microsoft browser case to modern digital markets, unpacking how courts define monopoly power and distinguish competition from exclusion.",
    contentType: "guide",
    placements: ["guides-index"],
    category: "Policy & Law",
    editorialFormat: "Verified Explainer",
    topics: [
      "Antitrust",
      "Platform Economics",
      "Microsoft",
      "Policy",
      "Regulation",
    ],
    publishedAt: "November 10, 2026",
    readingTime: "6 min read",
    author: {
      name: "Quill Reference Desk",
      role: "Competition Policy & Digital Markets",
    },
    body: [
      "Holding a large market share—or even a monopoly earned through a superior product—is not automatically illegal under U.S. or international competition law. Antitrust enforcement turns on whether a dominant firm unlawfully maintains or extends that power through exclusionary conduct rather than competition on the merits.",
    ],
    sections: [
      {
        heading: "1. Defining the Relevant Market and Barriers to Entry",
        paragraphs: [
          "Every major platform case begins by defining the relevant product and geographic market and examining barriers to entry. In United States v. Microsoft, the District Court identified Intel-compatible PC operating systems as the relevant market and showed that the 'applications barrier to entry'—users wanted the OS with the most apps, and developers wrote for the OS with the most users—protected Windows against new entrants.",
        ],
      },
      {
        heading: "2. Exclusionary Contracts, Tying, and Remedial Limits",
        paragraphs: [
          "Courts distinguish aggressive price or feature improvements (such as shipping a free browser) from exclusionary restrictions that block rivals' access to distribution channels—such as penalizing device makers or bundling software solely to choke off an emerging middleware competitor.",
          "Even when liability is established, designing effective remedies remains difficult: structural breakups are frequently overturned on appeal or slow to execute, while behavioral consent decrees require continuous technical monitoring as software architectures evolve.",
        ],
      },
    ],
    keyTakeaways: [
      "Dominance alone is lawful; antitrust prohibits exclusionary conduct that blocks rivals' access to users or distribution.",
      "Network effects and 'applications barriers' are central to how courts assess platform monopoly durability.",
      "Behavioral decrees require ongoing oversight, while structural breakups face high appellate hurdles.",
    ],
    sources: [
      {
        title: "U.S. v. Microsoft: Court's Findings of Fact",
        publisher: "U.S. Department of Justice, Antitrust Division",
        publishedAt: "November 5, 1999",
        url: "https://www.justice.gov/atr/us-v-microsoft-proposed-findings-fact-0",
        sourceType: "primary",
        supports:
          "Judicial framework for market definition, barriers to entry, tying, and exclusionary distribution analysis.",
      },
    ],
  },
];
