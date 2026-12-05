import { eq, inArray } from "drizzle-orm";
import crypto from "node:crypto";
import { getDb } from "../src/server/db";
import {
  authors,
  categories,
  tags,
  contents,
  contentTags,
  opportunities,
  opportunityTags,
  siteSettings,
  user,
} from "../src/server/db/schema";
import { getAuth } from "../src/server/lib/auth";
import { estimateReadingTime } from "../src/server/lib/utils";
import type { ArticleSource } from "../src/server/types/domain";

const LEGACY_CONTENT_IDS = [
  "cnt_hero_funding",
  "cnt_news_nelfund",
  "cnt_news_climate_fund",
  "cnt_news_remote_tech",
  "cnt_guide_sop",
  "cnt_guide_grant_budget",
  "cnt_article_research_collab",
  "cnt_discover_directory",
  "cnt_discover_founders_kit",
];

const LEGACY_OPPORTUNITY_IDS = [
  "opp_chevening_africa",
  "opp_mtn_stem",
  "opp_tef_grant",
  "opp_research_microgrant",
  "opp_paystack_intern",
  "opp_policy_fellowship",
  "opp_expired_archive",
];

async function ensureSeedAdmin() {
  const email = process.env.ADMIN_SEED_EMAIL?.trim();
  const password = process.env.ADMIN_SEED_PASSWORD?.trim();
  const name = process.env.ADMIN_SEED_NAME?.trim() || "Quill Lead Editor";

  if (!email || !password) {
    console.log(
      "Skipping staff user seed (set ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD in .env.local or run `npm run create:admin`)."
    );
    return null;
  }

  const db = getDb();
  const existing = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.id, existing[0].id));
    return existing[0].id;
  }

  const created = await getAuth().api.createUser({
    body: {
      email,
      password,
      name,
      role: "admin",
    },
  });

  await db
    .update(user)
    .set({ emailVerified: true })
    .where(eq(user.id, created.user.id));

  console.log(`Seeded admin staff account for ${email}`);
  return created.user.id;
}

async function seed() {
  const db = getDb();
  const adminUserId = await ensureSeedAdmin();

  // Remove prior placeholder seed entries so only verified reporting & opportunities remain
  await db.delete(contents).where(inArray(contents.id, LEGACY_CONTENT_IDS));
  await db
    .delete(opportunities)
    .where(inArray(opportunities.id, LEGACY_OPPORTUNITY_IDS));

  const authorRows = [
    {
      id: "auth_amara",
      name: "Quill Education & Policy Desk",
      slug: "education-policy-desk",
      roleTitle: "Editorial Research Team",
      bio: "Source-verified reporting on higher education financing, national credential systems, and public policy across Nigeria and Africa.",
      avatarUrl: null,
      userId: adminUserId,
    },
    {
      id: "auth_tunde",
      name: "Quill Technology & Venture Desk",
      slug: "technology-venture-desk",
      roleTitle: "Editorial Research Team",
      bio: "Source-verified coverage of digital talent programmes, paid open-source fellowships, and African technical ecosystems.",
      avatarUrl: null,
      userId: null,
    },
    {
      id: "auth_zainab",
      name: "Quill Fellowships & Grants Desk",
      slug: "fellowships-grants-desk",
      roleTitle: "Editorial Research Team",
      bio: "Curated application guides and primary-source directories for verified international scholarships and founder grants.",
      avatarUrl: null,
      userId: null,
    },
  ];

  for (const row of authorRows) {
    await db
      .insert(authors)
      .values(row)
      .onConflictDoUpdate({
        target: authors.id,
        set: {
          name: row.name,
          slug: row.slug,
          roleTitle: row.roleTitle,
          bio: row.bio,
        },
      });
  }

  const categoryRows = [
    {
      id: "cat_education",
      name: "Education & Funding",
      slug: "education-funding",
      description: "University admissions, tuition funding, and academic policy updates.",
      sectionScope: "all",
    },
    {
      id: "cat_tech",
      name: "Technology & Startups",
      slug: "technology-startups",
      description: "Digital talent pipelines, open-source fellowships, and innovation funding.",
      sectionScope: "all",
    },
    {
      id: "cat_policy",
      name: "Policy & Economy",
      slug: "policy-economy",
      description: "Public administration, credential systems, and continental development programs.",
      sectionScope: "news",
    },
    {
      id: "cat_careers",
      name: "Careers & Leadership",
      slug: "careers-leadership",
      description: "Entrepreneurship readiness, postgraduate strategy, and leadership fellowships.",
      sectionScope: "guide",
    },
    {
      id: "cat_research",
      name: "Science & Research",
      slug: "science-research",
      description: "Global health travel support and applied scientific mobility.",
      sectionScope: "article",
    },
    {
      id: "cat_tools",
      name: "Tools & Resources",
      slug: "tools-resources",
      description: "Verified official portals, credential services, and application utilities.",
      sectionScope: "discover",
    },
  ];

  for (const row of categoryRows) {
    await db
      .insert(categories)
      .values(row)
      .onConflictDoUpdate({
        target: categories.id,
        set: {
          name: row.name,
          description: row.description,
          sectionScope: row.sectionScope,
        },
      });
  }

  const tagRows = [
    { id: "tag_nigeria", name: "Nigeria", slug: "nigeria" },
    { id: "tag_africa", name: "Africa", slug: "africa" },
    { id: "tag_fully_funded", name: "Fully Funded", slug: "fully-funded" },
    { id: "tag_postgraduate", name: "Postgraduate", slug: "postgraduate" },
    { id: "tag_undergraduate", name: "Undergraduate", slug: "undergraduate" },
    { id: "tag_remote", name: "Remote", slug: "remote" },
    { id: "tag_climate", name: "Climate", slug: "climate" },
    { id: "tag_founders", name: "Founders", slug: "founders" },
    { id: "tag_policy", name: "Policy", slug: "policy" },
    { id: "tag_ai", name: "AI & Data", slug: "ai-data" },
  ];

  for (const row of tagRows) {
    await db
      .insert(tags)
      .values(row)
      .onConflictDoUpdate({
        target: tags.id,
        set: { name: row.name },
      });
  }

  const contentRows: Array<{
    id: string;
    slug: string;
    contentType: string;
    title: string;
    summary: string;
    bodyMarkdown: string;
    coverImageUrl: string | null;
    coverImageAlt: string | null;
    categoryId: string;
    authorId: string;
    region: string;
    sourceName: string;
    sourceUrl: string;
    sources: ArticleSource[];
    topics: string[];
    placements: string[];
    status: string;
    publishedAt: Date;
    seoTitle: string | null;
    seoDescription: string | null;
    tagIds: string[];
  }> = [
    {
      id: "cnt_report_international_scholarships_2027",
      slug: "navigating-2027-international-scholarship-cycles-verified-portals",
      contentType: "article",
      title: "Navigating the 2027 International Scholarship Cycles: Verified Deadlines and Portals",
      summary:
        "From Commonwealth Shared Scholarships closing on December 8, 2026 to Erasmus Mundus, DAAD EPOS, and Mastercard Foundation intakes, here are the verified timelines shaping postgraduate funding for 2027.",
      bodyMarkdown: `International scholarship windows for 2027 entry follow staggered institutional schedules rather than a single global calendar. For African and Commonwealth applicants, separating currently open portals from closed bilateral cycles prevents wasted preparation effort and clarifies where genuine funding remains accessible.

## Open Full-Tuition UK and European Windows

The [Commonwealth Shared Scholarships 2027/2028](https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-applications/) application portal opened on November 10, 2026 and closes on **December 8, 2026 at 16:00 GMT**. Administered by the [Commonwealth Scholarship Commission](https://cscuk.fcdo.gov.uk/) in partnership with UK universities, the award funds one-year full-time taught Master's degrees for candidates from eligible low- and middle-income Commonwealth countries who cannot otherwise afford UK study. Selected scholars receive full tuition coverage, return airfare, thesis grants, and a monthly stipend of **£1,712** outside London or **£2,000** in London.

For multi-country European study, the European Union's [Erasmus Mundus Joint Masters](https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters-scholarships) programme funds study across consortia of partner universities. Candidates review eligible degrees directly inside the [Erasmus Mundus Catalogue](https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en) and apply to up to three programmes in one academic cycle, with consortium deadlines commonly falling between December 2026 and February 2027. Full scholarship recipients receive a tuition fee waiver plus a **€1,400 monthly living allowance** for up to 24 months and travel support.

## Career-Backed Programmes and University-Routed Awards

In Germany, the [DAAD EPOS programme](https://www.daad.de/en/information-services-for-higher-education-institutions/further-information-on-daad-programmes/epos/) targets graduates holding at least two years of documented professional experience in development-related fields. Master's recipients receive **€992 per month** (or **€1,400 per month** at doctoral level) alongside insurance and travel coverage, with course deadlines stretching across late 2026 and early 2027 through participating German universities listed on [daad.de](https://www.daad.de).

Meanwhile, the Mastercard Foundation Scholars Program operates without a centralized scholarship application form. Candidates apply directly through participating partner institutions such as Ashesi University, KNUST, Makerere University, the University of Cape Town, the University of Pretoria, CMU Africa, African Leadership University, UC Berkeley, McGill, UBC, University of Toronto, University of Edinburgh, University of Cambridge, and Sciences Po.

## Bilateral Fellowships Already Closed for 2027 Entry

Two prominent leadership cycles have already closed their portals for the 2027 intake:

* **Chevening Scholarships (2027/2028):** Opened August 4, 2026 and closed on **October 6, 2026**. Applicants in the pipeline must meet the two-year (2,800 hours) work experience threshold and secure an unconditional UK university offer by **July 8, 2027**. The next intake opens in August 2027.
* **Mandela Washington Fellowship (2027 Cohort):** Opened September 22, 2026 and closed on **October 13, 2026**, with semi-finalist interviews conducted by U.S. Embassies and Consulates between November 2026 and January 2027.

> **Verification checklist:** Always submit applications strictly through official consortium portals, partner university admissions offices, or government commission websites rather than third-party intermediaries.`,
      coverImageUrl: null,
      coverImageAlt: null,
      categoryId: "cat_education",
      authorId: "auth_amara",
      region: "Africa",
      sourceName: "Commonwealth Scholarship Commission (UK)",
      sourceUrl: "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-applications/",
      sources: [
        {
          label: "Commonwealth Shared Scholarships 2027/2028 Applications",
          url: "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-applications/",
          keyword: "monthly stipend",
        },
        {
          label: "European Commission — Erasmus Mundus Joint Masters",
          url: "https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters-scholarships",
          keyword: "€1,400 monthly living allowance",
        },
        {
          label: "EACEA Erasmus Mundus Catalogue",
          url: "https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en",
          keyword: "consortium deadlines",
        },
        {
          label: "DAAD — Development-Related Postgraduate Courses (EPOS)",
          url: "https://www.daad.de/en/information-services-for-higher-education-institutions/further-information-on-daad-programmes/epos/",
          keyword: "€992 per month",
        },
        {
          label: "Mastercard Foundation Official Portal",
          url: "https://www.mastercardfdn.org",
          keyword: "Mastercard Foundation Scholars Program",
        },
        {
          label: "Chevening Scholarships Official Portal",
          url: "https://www.chevening.org",
          keyword: "Chevening Scholarships",
        },
        {
          label: "Mandela Washington Fellowship Official Portal",
          url: "https://mandelawashingtonfellowship.org/",
          keyword: "Mandela Washington Fellowship",
        },
      ],
      topics: ["Scholarships", "2027 Cycle", "International Education"],
      placements: ["hero", "featured"],
      status: "published",
      publishedAt: new Date("2026-11-28T09:00:00Z"),
      seoTitle: "2027 International Scholarship Cycles: Verified Deadlines & Official Portals",
      seoDescription:
        "Verified timelines and financial stipends for Commonwealth Shared Scholarships, Erasmus Mundus, DAAD EPOS, Mastercard Foundation, Chevening, and YALI.",
      tagIds: ["tag_nigeria", "tag_africa", "tag_fully_funded", "tag_postgraduate"],
    },
    {
      id: "cnt_news_nelfund_375b",
      slug: "nelfund-cumulative-disbursements-reach-375-billion-naira-across-320-institutions",
      contentType: "news",
      title: "NELFUND Cumulative Student Loan Disbursements Reach ₦400.90 Billion Across 325 Institutions",
      summary:
        "Official December 2, 2026 disclosures from Nigeria's education loan fund show ₦218.85 billion remitted for institutional fees alongside ₦182.05 billion in student upkeep stipends across 325 tertiary institutions.",
      bodyMarkdown: `Total student financing disbursed under the [Nigerian Education Loan Fund (NELFUND)](https://nelf.gov.ng) has reached **₦400.90 billion** (₦400,901,649,972.25) as of NELFUND's December 2, 2026 update, spanning **1,857,911 cumulative loan payments** for more than **1.1 million** individual students across **325 public tertiary institutions** nationwide.

## Breakdown Between Tuition Remittances and Student Upkeep

Since the application portal opened on May 24, 2024, the scheme has processed disbursements across two distinct tracks:

* **Institutional fees:** **₦218.85 billion** paid directly to public universities, polytechnics, and colleges of education to cover mandatory institutional charges.
* **Student upkeep:** **₦182.05 billion** disbursed directly to beneficiary student bank accounts to support monthly living expenses.

For the 2025/2026 academic session, the main student loan application window ran from October 23, 2025 through January 31, 2026 before subsequent cohort processing.

## Repayment Structure and Eligibility Mechanics

Loans administered through the NELFUND system are **interest-free**. Repayment is deferred during academic study and the mandatory National Youth Service Corps (NYSC) period, commencing two years after NYSC completion.

Applicants must verify their Joint Admissions and Matriculation Board (JAMB) admission details, National Identification Number (NIN), and Bank Verification Number (BVN) directly through the self-service portal, while their home institution confirms enrollment and approved fee schedules before funds are released.`,
      coverImageUrl: null,
      coverImageAlt: null,
      categoryId: "cat_education",
      authorId: "auth_amara",
      region: "Nigeria",
      sourceName: "Nigerian Education Loan Fund (NELFUND)",
      sourceUrl: "https://nelf.gov.ng",
      sources: [
        {
          label: "Nigerian Education Loan Fund (NELFUND) Portal",
          url: "https://nelf.gov.ng",
          keyword: "self-service portal",
        },
        {
          label: "Federal Ministry of Education Nigeria",
          url: "https://education.gov.ng",
          keyword: "public tertiary institutions",
        },
      ],
      topics: ["NELFUND", "Nigeria", "Higher Education"],
      placements: ["homepage_news", "featured"],
      status: "published",
      publishedAt: new Date("2026-12-03T10:30:00Z"),
      seoTitle: null,
      seoDescription: null,
      tagIds: ["tag_nigeria", "tag_undergraduate", "tag_policy"],
    },
    {
      id: "cnt_news_3mtt_cohort5",
      slug: "nigeria-3mtt-transitions-cohort-5-demand-led-financing",
      contentType: "news",
      title: "Nigeria's 3MTT Programme Advances to Cohort 5 With ₦4 Billion Earmarked Under Demand-Led Model",
      summary:
        "Following 179,000 fellows trained across Cohorts 1–4 and DeepTech, NITDA and FMCIDE shift Cohorts 5 and 6 to results-based financing with European Union, Denmark, and MacArthur partner funding ahead of December 2026 delivery announcements.",
      bodyMarkdown: `Nigeria's [3 Million Technical Talent (3MTT)](https://3mtt.nitda.gov.ng) initiative is moving into **Cohorts 5 and 6** under a revised demand-led, results-based financing framework overseen by the [National Information Technology Development Agency (NITDA)](https://nitda.gov.ng) and the [Federal Ministry of Communications, Innovation and Digital Economy (FMCIDE)](https://fmcide.gov.ng).

## Scale Reached Through Cohorts 1–4 and DeepTech

Programme delivery figures show **179,000 fellows** trained across Cohorts 1 through 4 and the DeepTech track, drawn from more than **1.8 million registrations** nationwide. Including community learning circles and ecosystem partners, over **300,000 beneficiaries** have been reached across all 36 states and the Federal Capital Territory alongside more than **200 delivery partners**.

## Financing Shift and Scheduled Cohort 5 Rollout

For Cohorts 5 and 6, roughly **₦4 billion** has been earmarked to tie training provider compensation to verified skills delivery and job-readiness outcomes, reinforced by international collaboration with the European Union and Denmark (implemented via GIZ DTC Nigeria, HAUS, and ESTDEV) as well as the MacArthur Foundation through Blue Sapphire Hub.

According to the rollout timetable on the [3MTT delivery portal](https://delivery.3mtt.gov.ng):

1. **December 9, 2026:** Announcement of selected Cohort 5 delivery partners.
2. **December 10, 2026:** Partner contracting formalisation.
3. **January 20, 2027:** Commencement of Cohort 5 fellowship training across participating centres.`,
      coverImageUrl: null,
      coverImageAlt: null,
      categoryId: "cat_tech",
      authorId: "auth_tunde",
      region: "Nigeria",
      sourceName: "3MTT / NITDA Nigeria",
      sourceUrl: "https://3mtt.nitda.gov.ng",
      sources: [
        {
          label: "3MTT Official Fellowship Portal",
          url: "https://3mtt.nitda.gov.ng",
          keyword: "179,000 fellows",
        },
        {
          label: "3MTT Programme Delivery Portal",
          url: "https://delivery.3mtt.gov.ng",
          keyword: "December 9, 2026",
        },
        {
          label: "National Information Technology Development Agency (NITDA)",
          url: "https://nitda.gov.ng",
          keyword: "200 delivery partners",
        },
        {
          label: "Federal Ministry of Communications, Innovation and Digital Economy",
          url: "https://fmcide.gov.ng",
          keyword: "₦4 billion",
        },
      ],
      topics: ["3MTT", "NITDA", "Digital Skills"],
      placements: ["homepage_news"],
      status: "published",
      publishedAt: new Date("2026-11-29T08:00:00Z"),
      seoTitle: null,
      seoDescription: null,
      tagIds: ["tag_nigeria", "tag_ai", "tag_policy"],
    },
    {
      id: "cnt_news_fme_essverify",
      slug: "federal-ministry-of-education-moves-credential-authentication-to-essverify",
      contentType: "news",
      title: "Federal Ministry of Education Discontinues Walk-In Transcript Submissions in Favour of ESSVerify",
      summary:
        "Credential authentication for international study and foreign-degree evaluation for NYSC or Nigerian employment now process digitally through ESSVerify, with QR verification and direct institutional transcript dispatch.",
      bodyMarkdown: `Nigeria's [Federal Ministry of Education](https://education.gov.ng) has transitioned certificate authentication and degree evaluation to its automated [ESSVerify portal](https://essverify.education.gov.ng), ending walk-in physical submissions at the Abuja ministry secretariat.

## What the System Covers

The Education Support Services portal handles two distinct verification workflows:

* **Authentication:** Certification of Nigerian university, polytechnic, and secondary credentials required by foreign universities, scholarship boards, and licensing authorities.
* **Evaluation:** Equivalence assessment of foreign degrees required by Nigerian employers or the National Youth Service Corps (NYSC) mobilization process.

## Digital Processing Workflow

Applicants create an online dossier on the verification portal, generate a Remita Retrieval Reference (RRR) invoice for statutory processing fees, and track application stages remotely. To curb document fraud, issuing universities and registrars dispatch official academic transcripts directly to \`ess1@education.gov.ng\`, and completed ministerial letters incorporate a QR code and unique tracking ID for third-party inspection.`,
      coverImageUrl: null,
      coverImageAlt: null,
      categoryId: "cat_policy",
      authorId: "auth_amara",
      region: "Nigeria",
      sourceName: "Federal Ministry of Education ESSVerify",
      sourceUrl: "https://essverify.education.gov.ng",
      sources: [
        {
          label: "FME Education Support Services (ESSVerify)",
          url: "https://essverify.education.gov.ng",
          keyword: "verification portal",
        },
        {
          label: "Federal Ministry of Education Nigeria",
          url: "https://education.gov.ng",
          keyword: "certificate authentication",
        },
      ],
      topics: ["Credentials", "Nigeria", "Public Services"],
      placements: ["homepage_news", "trending"],
      status: "published",
      publishedAt: new Date("2026-11-22T12:00:00Z"),
      seoTitle: null,
      seoDescription: null,
      tagIds: ["tag_nigeria", "tag_policy", "tag_postgraduate"],
    },
    {
      id: "cnt_guide_commonwealth_emjm_2027",
      slug: "guide-applying-commonwealth-shared-and-erasmus-mundus-2027",
      contentType: "guide",
      title: "How to Apply for Commonwealth Shared Scholarships and Erasmus Mundus for 2027 Entry",
      summary:
        "A practical breakdown of dual-portal admissions rules, degree thresholds, transcript authentication, and scholarship funding terms for candidates targeting 2027 UK and European Master's degrees.",
      bodyMarkdown: `Both the [Commonwealth Shared Scholarship](https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-applications/) and [Erasmus Mundus Joint Masters (EMJM)](https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters-scholarships) fund full-time postgraduate study without charging application portal fees—yet their selection workflows work very differently.

## Pathway 1: Commonwealth Shared Scholarships (Closes December 8, 2026)

1. **Confirm academic standing:** Applicants need a first degree of at least upper second class (2:1) honours standard—or a lower second class (2:2) paired with a relevant postgraduate qualification—and must demonstrate financial need proving they cannot fund UK tuition independently.
2. **Submit dual applications:** Before **December 8, 2026 at 16:00 GMT**, you must submit an application on the Commonwealth Scholarship Commission's CSC Central system *and* apply separately for admission to an approved course at a participating UK university.
3. **Budgeting benchmark:** Funded awards cover full tuition, approved economy return flights, arrival and thesis grants, plus living stipends of **£1,712/month** outside London or **£2,000/month** inside London.

## Pathway 2: Erasmus Mundus Joint Masters (Multi-Country European Track)

1. **Select up to three programmes:** Browse accredited joint Master's degrees in the [EACEA Erasmus Mundus Catalogue](https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en). Each candidate may apply for at most **three programmes** in a given selection cycle.
2. **Apply to the consortium:** Unlike CSC, you apply directly to each consortium's admissions portal (commonly open between October and January/February depending on the degree).
3. **Award value:** Successful fellows receive full tuition coverage, travel/installation support, and **€1,400/month** across up to **24 months** while studying across at least two European countries.

## Preparing Verified Academic Credentials Early

Foreign university admissions teams routinely inspect credential authenticity alongside transcripts. Nigerian applicants needing federal authentication should start early on [ESSVerify](https://essverify.education.gov.ng), while candidates evaluating degrees for UK or North American admissions can verify official equivalency rules through [UK ENIC](https://www.enic.org.uk) or [World Education Services (WES)](https://www.wes.org).`,
      coverImageUrl: null,
      coverImageAlt: null,
      categoryId: "cat_education",
      authorId: "auth_zainab",
      region: "International",
      sourceName: "CSC UK & European Commission EACEA",
      sourceUrl: "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-applications/",
      sources: [
        {
          label: "CSC Central — Commonwealth Shared Scholarships",
          url: "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-applications/",
          keyword: "CSC Central",
        },
        {
          label: "EACEA Erasmus Mundus Programme Catalogue",
          url: "https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en",
          keyword: "three programmes",
        },
        {
          label: "European Commission — Erasmus Mundus Scholarships",
          url: "https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters-scholarships",
          keyword: "consortium's admissions portal",
        },
        {
          label: "FME ESSVerify Credential Portal",
          url: "https://essverify.education.gov.ng",
          keyword: "ESSVerify",
        },
        {
          label: "UK ENIC Official Qualification Recognition",
          url: "https://www.enic.org.uk",
          keyword: "UK ENIC",
        },
        {
          label: "World Education Services (WES)",
          url: "https://www.wes.org",
          keyword: "World Education Services",
        },
      ],
      topics: ["Application Guides", "Commonwealth", "Erasmus Mundus"],
      placements: ["homepage_guides", "featured"],
      status: "published",
      publishedAt: new Date("2026-11-24T14:00:00Z"),
      seoTitle: null,
      seoDescription: null,
      tagIds: ["tag_nigeria", "tag_africa", "tag_fully_funded", "tag_postgraduate"],
    },
    {
      id: "cnt_guide_tef_grant_2027",
      slug: "preparing-for-tony-elumelu-foundation-entrepreneurship-programme",
      contentType: "guide",
      title: "Preparing a Competitive Application for the Tony Elumelu Foundation Entrepreneurship Programme",
      summary:
        "What African founders across all 54 countries need ready ahead of the annual January–March TEFConnect intake for training, mentorship, and non-refundable USD $5,000 seed capital.",
      bodyMarkdown: `The [Tony Elumelu Foundation (TEF)](https://www.tonyelumelufoundation.org) Entrepreneurship Programme remains one of the largest pan-African non-dilutive startup pipelines, open to citizens and legal residents across all **54 African countries**.

## Core Eligibility and Annual Intake Cadence

Applications are hosted exclusively on [TEFConnect](https://www.tefconnect.com) during its typical annual intake from **January 1 to March 1**. Key criteria include:

* **Age requirement:** Applicants must be at least **18 years old**.
* **Business stage:** Both scalable early-stage business ideas and existing enterprises operating for **zero to five years** are eligible (check specific cohort sub-programme guidance when portals open).
* **Grant support:** Finalists who complete the 12-week business training, mentorship, and pitch assessment receive **USD $5,000 in non-refundable seed capital**.

## Preparing Before the Portal Opens

1. **Map unit economics honestly:** Avoid broad market guesses; state unit price, customer acquisition cost, local supply constraints, and how the $5,000 tranche converts directly into revenue-generating capacity.
2. **Show traction proportional to stage:** Pre-revenue ideas need validated customer interviews or prototype pilots; operating ventures should share monthly revenue figures and registration details.
3. **Prepare clear identification early:** Ensure government-issued photo ID matches the applicant's full name across profile and banking records prior to due diligence.`,
      coverImageUrl: null,
      coverImageAlt: null,
      categoryId: "cat_careers",
      authorId: "auth_zainab",
      region: "Africa",
      sourceName: "Tony Elumelu Foundation",
      sourceUrl: "https://www.tonyelumelufoundation.org",
      sources: [
        {
          label: "Tony Elumelu Foundation Official Website",
          url: "https://www.tonyelumelufoundation.org",
          keyword: "Entrepreneurship Programme",
        },
        {
          label: "TEFConnect Application Portal",
          url: "https://www.tefconnect.com",
          keyword: "USD $5,000 in non-refundable seed capital",
        },
      ],
      topics: ["Founders", "Grants", "Africa"],
      placements: ["homepage_guides"],
      status: "published",
      publishedAt: new Date("2026-11-20T11:00:00Z"),
      seoTitle: null,
      seoDescription: null,
      tagIds: ["tag_africa", "tag_founders", "tag_nigeria"],
    },
    {
      id: "cnt_article_opensource_fellowships",
      slug: "paid-global-open-source-fellowships-open-to-african-developers",
      contentType: "article",
      title: "Inside Paid Global Open-Source Fellowships Open to African Developers",
      summary:
        "How Outreachy and Google Summer of Code structure remote engineering stipends, contribution windows, and eligibility rules for developers building careers from Nigeria and across Africa.",
      bodyMarkdown: `Paid open-source mentorships offer software engineers, technical writers, designers, and data practitioners a direct path to global engineering experience without geographic relocation barriers.

## Outreachy: Diversity-Focused Remote Internships

Administered by Software Freedom Conservancy via [outreachy.org](https://www.outreachy.org), Outreachy provides **USD $7,000 total stipends** for three-month full-time remote internships (**30 hours per week**) across open-source and open-science communities.

* **Eligibility:** Open worldwide to applicants aged **18 and over** who belong to groups underrepresented in technology, provided they have not previously completed an Outreachy or Google Summer of Code internship.
* **Annual timing:** Initial applications open in **early February** for the Mid-Year cohort and **late August** for the End-of-Year cohort, followed by a mentored contribution phase before final intern selection.

## Google Summer of Code (GSoC): Contribution-Led Stipends

[Google Summer of Code](https://summerofcode.withgoogle.com/) welcomes contributors aged **18 and above** globally—including non-students who are new or beginner contributors to open source, up to a lifetime limit of two participations.

* **Project sizing and stipends:** Contributors propose Small (~90 hours), Medium (~175 hours), or Large (~350 hours) coding projects, with contributor proposals traditionally opening in **March**. Stipends are adjusted by country using purchasing power parity (with United States base rates of $1,500, $3,000, and $6,000 paid 45% at midterm and 55% upon final mentor pass).

## Building Readiness Locally First

In Nigeria, developers sharpening fundamentals before entering international contribution sprints often combine community cohorts—such as NITDA's [3MTT programme](https://3mtt.nitda.gov.ng)—with public issue tracking on GitHub repositories months before proposal windows open.`,
      coverImageUrl: null,
      coverImageAlt: null,
      categoryId: "cat_tech",
      authorId: "auth_tunde",
      region: "Global",
      sourceName: "Outreachy & Google Summer of Code",
      sourceUrl: "https://www.outreachy.org",
      sources: [
        {
          label: "Outreachy Official Internship Portal",
          url: "https://www.outreachy.org",
          keyword: "USD $7,000 total stipends",
        },
        {
          label: "Google Summer of Code Portal",
          url: "https://summerofcode.withgoogle.com/",
          keyword: "purchasing power parity",
        },
        {
          label: "3MTT Nigeria Programme Portal",
          url: "https://3mtt.nitda.gov.ng",
          keyword: "community cohorts",
        },
      ],
      topics: ["Open Source", "Remote Fellowships", "Software Engineering"],
      placements: ["trending", "featured"],
      status: "published",
      publishedAt: new Date("2026-11-18T15:00:00Z"),
      seoTitle: null,
      seoDescription: null,
      tagIds: ["tag_remote", "tag_africa", "tag_nigeria", "tag_ai"],
    },
    {
      id: "cnt_discover_verified_portals",
      slug: "directory-of-official-scholarship-grant-and-credential-portals",
      contentType: "discover",
      title: "Directory of Official Scholarship, Grant, and Credential Verification Portals",
      summary:
        "A bookmark-ready reference table linking directly to primary government education portals, scholarship commissions, open-source mentorships, and degree evaluation bodies.",
      bodyMarkdown: `Every programme covered across Quill links exclusively to primary institutional domains. Bookmark this reference list to verify deadlines directly at the source before sharing documents or paying official statutory processing fees.

## Nigerian Public Education & Talent Portals

* **Student Loans:** Apply directly on the [NELFUND Portal](https://nelf.gov.ng) — no physical agent applications exist.
* **Federal Talent Training:** Track [3MTT Cohorts](https://3mtt.nitda.gov.ng), partner rollout schedules on [delivery.3mtt.gov.ng](https://delivery.3mtt.gov.ng), and agency notices from [NITDA](https://nitda.gov.ng) and [FMCIDE](https://fmcide.gov.ng).
* **Degree Authentication & Evaluation:** Process digital credential verification through [FME ESSVerify](https://essverify.education.gov.ng) under the [Federal Ministry of Education](https://education.gov.ng).

## International Scholarships & Fellowships

* **UK Government Awards:** [Commonwealth Scholarship Commission (CSC)](https://cscuk.fcdo.gov.uk/) and [Chevening Scholarships](https://www.chevening.org).
* **European & German Postgraduate Awards:** [European Commission EMJM](https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters-scholarships), [EACEA Course Catalogue](https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en), and [DAAD Germany](https://www.daad.de).
* **Africa & US Leadership / Founders:** [Mastercard Foundation](https://www.mastercardfdn.org), [Mandela Washington Fellowship](https://mandelawashingtonfellowship.org/), [Tony Elumelu Foundation](https://www.tonyelumelufoundation.org), and [TEFConnect](https://www.tefconnect.com).
* **Global Health & Open Source:** [Grand Challenges Portal](https://gcgh.grandchallenges.org/), [Outreachy](https://www.outreachy.org), and [Google Summer of Code](https://summerofcode.withgoogle.com/).

## Foreign Credential Evaluation Agencies

Verify institutional equivalence standards prior to international admission or licensing through [World Education Services (WES)](https://www.wes.org) and [UK ENIC](https://www.enic.org.uk).`,
      coverImageUrl: null,
      coverImageAlt: null,
      categoryId: "cat_tools",
      authorId: "auth_zainab",
      region: "Global",
      sourceName: "Official Institutional Portals",
      sourceUrl: "https://essverify.education.gov.ng",
      sources: [
        { label: "NELFUND Official Portal", url: "https://nelf.gov.ng" },
        { label: "FME ESSVerify Portal", url: "https://essverify.education.gov.ng" },
        { label: "Commonwealth Scholarship Commission (UK)", url: "https://cscuk.fcdo.gov.uk/" },
        { label: "EACEA Erasmus Mundus Catalogue", url: "https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en" },
        { label: "DAAD Scholarship Portal", url: "https://www.daad.de" },
        { label: "World Education Services (WES)", url: "https://www.wes.org", keyword: "World Education Services" },
        { label: "UK ENIC", url: "https://www.enic.org.uk", keyword: "UK ENIC" },
      ],
      topics: ["Verification", "Portals", "Scholarships"],
      placements: ["trending"],
      status: "published",
      publishedAt: new Date("2026-11-15T10:00:00Z"),
      seoTitle: null,
      seoDescription: null,
      tagIds: ["tag_nigeria", "tag_africa", "tag_fully_funded"],
    },
    {
      id: "cnt_discover_global_health_mobility",
      slug: "active-global-health-travel-awards-and-research-mobility",
      contentType: "discover",
      title: "Active Global Health Travel Awards and Research Mobility Programmes for LMIC Scholars",
      summary:
        "Funding pathways supporting low- and middle-income country researchers presenting work internationally, anchored by Grand Challenges Global Health Travel Awards open through January 2027.",
      bodyMarkdown: `Conference travel grants and specialist doctoral funding help researchers across Africa participate directly in international scientific forums without drawing down personal salaries.

## Keystone Symposia Global Health Travel Awards

Administered on the [Grand Challenges portal](https://gcgh.grandchallenges.org/) and supported by the [Gates Foundation](https://www.gatesfoundation.org), the **Keystone Symposia Global Health Travel Awards** fund eligible researchers, students, and postdoctoral fellows based in low- and middle-income countries (LMICs) to attend global health scientific meetings.

* **Open intake dates:** Applications opened on **August 25, 2026** and run through **January 9, 2027**, with conference-specific windows extending up to **January 19, 2027**.
* **Scope:** Supports airfare, accommodation, and conference registration for researchers working on infectious disease, maternal and child health, vaccines, and global health systems. Additional calls are catalogued on [grandchallenges.org](https://www.grandchallenges.org).

## Complementary Postgraduate Research Mobility

Early-career health and policy researchers seeking longer degree-bearing placements can pair short travel awards with multi-year schemes via [DAAD EPOS](https://www.daad.de/en/information-services-for-higher-education-institutions/further-information-on-daad-programmes/epos/) (€1,400/month for PhD candidates under EPOS) and [Erasmus Mundus Joint Masters](https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters-scholarships) interdisciplinary life-science consortia.`,
      coverImageUrl: null,
      coverImageAlt: null,
      categoryId: "cat_research",
      authorId: "auth_amara",
      region: "Africa",
      sourceName: "Grand Challenges / Gates Foundation",
      sourceUrl: "https://gcgh.grandchallenges.org/",
      sources: [
        {
          label: "Grand Challenges Official Grants Portal",
          url: "https://gcgh.grandchallenges.org/",
          keyword: "Keystone Symposia Global Health Travel Awards",
        },
        {
          label: "Grand Challenges Global Network",
          url: "https://www.grandchallenges.org",
          keyword: "global health systems",
        },
        {
          label: "Gates Foundation",
          url: "https://www.gatesfoundation.org",
          keyword: "Gates Foundation",
        },
        {
          label: "DAAD EPOS Doctoral & Master's Funding",
          url: "https://www.daad.de/en/information-services-for-higher-education-institutions/further-information-on-daad-programmes/epos/",
          keyword: "€1,400/month",
        },
      ],
      topics: ["Global Health", "Research Grants", "Travel Awards"],
      placements: [],
      status: "published",
      publishedAt: new Date("2026-11-12T09:00:00Z"),
      seoTitle: null,
      seoDescription: null,
      tagIds: ["tag_africa", "tag_fully_funded", "tag_postgraduate"],
    },
  ];

  for (const row of contentRows) {
    const { tagIds, ...data } = row;
    const readingTimeMinutes = estimateReadingTime(data.bodyMarkdown);
    await db
      .insert(contents)
      .values({
        ...data,
        readingTimeMinutes,
      })
      .onConflictDoUpdate({
        target: contents.id,
        set: {
          slug: data.slug,
          contentType: data.contentType,
          title: data.title,
          summary: data.summary,
          bodyMarkdown: data.bodyMarkdown,
          coverImageUrl: data.coverImageUrl,
          coverImageAlt: data.coverImageAlt,
          categoryId: data.categoryId,
          authorId: data.authorId,
          region: data.region,
          sourceName: data.sourceName,
          sourceUrl: data.sourceUrl,
          sources: data.sources,
          topics: data.topics,
          placements: data.placements,
          readingTimeMinutes,
          status: data.status,
          publishedAt: data.publishedAt,
          seoTitle: data.seoTitle,
          seoDescription: data.seoDescription,
        },
      });

    await db.delete(contentTags).where(eq(contentTags.contentId, data.id));
    for (const tagId of tagIds) {
      await db
        .insert(contentTags)
        .values({ contentId: data.id, tagId })
        .onConflictDoNothing();
    }
  }

  const opportunityRows = [
    {
      id: "opp_csc_shared_2027",
      slug: "commonwealth-shared-scholarships-2027-2028",
      opportunityType: "scholarship",
      title: "Commonwealth Shared Scholarships 2027/2028",
      providerName: "Commonwealth Scholarship Commission (UK)",
      summary:
        "Fully funded one-year UK taught Master's scholarship for candidates from eligible developing Commonwealth nations, closing December 8, 2026 at 16:00 GMT.",
      descriptionMarkdown: `The [Commonwealth Shared Scholarship](https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-applications/) enables candidates from least developed, low-, and lower-middle-income Commonwealth countries to complete full-time taught Master's degrees at participating UK universities across development-relevant fields.

## Financial Coverage (2027/2028 Rates)

* **Full tuition fees** jointly funded by the CSC and partner UK university
* **Monthly stipend:** **£1,712 per month** (or **£2,000 per month** at London institutions)
* **Travel & thesis support:** Approved economy return airfare, thesis grant, study travel grant, and TB test contribution where required`,
      eligibilityMarkdown: `* Citizen or permanent resident (or refugee status) of an eligible Commonwealth country, including Nigeria, Ghana, Kenya, Rwanda, and Uganda.
* Hold a first degree of at least upper second class (2:1) honours standard, or lower second class (2:2) plus a relevant postgraduate qualification.
* Unable to afford study in the United Kingdom without this scholarship.
* Available to begin full-time study in the UK by September/October 2027 and committed to returning home after completion.`,
      requirementsMarkdown: `* Online scholarship submission through CSC Central before December 8, 2026 (16:00 GMT)
* Separate admission application to an approved participating UK university Master's course
* Complete official university transcripts, degree certificate, and references`,
      benefitsMarkdown: `100% tuition waiver, **£1,712/month** (£2,000/month in London) living allowance, return airfare, and arrival/thesis grants.`,
      eligibleCountries: ["Nigeria", "Ghana", "Kenya", "Rwanda", "Uganda", "Tanzania"],
      eligibleRegions: ["Nigeria", "Africa", "International"],
      disciplines: ["Public Policy", "Climate Science", "Health Systems", "Engineering"],
      degreeLevel: "Master's",
      fundingType: "fully_funded",
      fundingAmount: "Full tuition + £1,712–£2,000/month",
      workMode: "onsite",
      duration: "12 months",
      location: "United Kingdom",
      skills: ["Research", "Policy Analysis"],
      deadlineType: "fixed",
      deadlineAt: new Date("2026-12-08T16:00:00Z"),
      sourceUrl: "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-applications/",
      applicationUrl: "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-applications/",
      verificationStatus: "verified",
      verifiedAt: new Date("2026-11-28T09:00:00Z"),
      verifiedByUserId: adminUserId,
      status: "published",
      isFeatured: true,
      publishedAt: new Date("2026-11-12T09:00:00Z"),
      tagIds: ["tag_nigeria", "tag_africa", "tag_fully_funded", "tag_postgraduate"],
    },
    {
      id: "opp_erasmus_mundus_2027",
      slug: "erasmus-mundus-joint-masters-scholarships-2027-2028",
      opportunityType: "scholarship",
      title: "Erasmus Mundus Joint Masters (EMJM) 2027–2028",
      providerName: "European Commission (EACEA)",
      summary:
        "EU-funded international Master's fellowships spanning consortia of European universities, offering full tuition waivers and €1,400/month stipends for up to 24 months.",
      descriptionMarkdown: `Funded under Erasmus+, [Erasmus Mundus Joint Masters](https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters-scholarships) deliver integrated graduate degrees taught across multiple European universities, awarding joint or multiple diplomas.

## How Applications Work

Candidates search accredited programmes inside the [EACEA Erasmus Mundus Catalogue](https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en) and apply directly to up to **three** degree consortia per academic cycle. Most scholarship-track consortium portals close between **December 2026 and February 2027**.`,
      eligibilityMarkdown: `* Open worldwide to students holding a first higher-education degree (Bachelor's or recognised equivalent).
* Final-year undergraduates who graduate prior to Master's enrollment may apply according to specific consortium rules.
* Previous EMJM scholarship holders are ineligible for a second EMJM grant.`,
      requirementsMarkdown: `* Official transcripts, diploma/graduation attestation, and English (or instruction language) proficiency proof
* Motivation statement and academic/professional reference letters per consortium guidelines`,
      benefitsMarkdown: `Full participation tuition waiver, **€1,400 monthly living stipend** for up to 24 months, travel, and installation support.`,
      eligibleCountries: ["Global", "Nigeria", "Ghana", "Kenya", "South Africa"],
      eligibleRegions: ["Africa", "International", "Global"],
      disciplines: ["Data Science", "Climate Science", "Engineering", "Public Health", "Economics"],
      degreeLevel: "Master's",
      fundingType: "fully_funded",
      fundingAmount: "Full tuition + €1,400/month",
      workMode: "onsite",
      duration: "12–24 months",
      location: "European Union Consortia",
      skills: ["Interdisciplinary Research", "Quantitative Analysis"],
      deadlineType: "rolling",
      deadlineAt: null,
      sourceUrl: "https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters-scholarships",
      applicationUrl: "https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en",
      verificationStatus: "verified",
      verifiedAt: new Date("2026-11-28T09:00:00Z"),
      verifiedByUserId: adminUserId,
      status: "published",
      isFeatured: true,
      publishedAt: new Date("2026-11-14T09:00:00Z"),
      tagIds: ["tag_nigeria", "tag_africa", "tag_fully_funded", "tag_postgraduate", "tag_climate"],
    },
    {
      id: "opp_daad_epos_2027",
      slug: "daad-epos-development-postgraduate-scholarships-germany",
      opportunityType: "scholarship",
      title: "DAAD Development-Related Postgraduate Courses (EPOS)",
      providerName: "German Academic Exchange Service (DAAD)",
      summary:
        "Fully funded German Master's and PhD awards for mid-career professionals with at least two years of work experience, paying €992/month (Master's) or €1,400/month (PhD).",
      descriptionMarkdown: `The [DAAD EPOS programme](https://www.daad.de/en/information-services-for-higher-education-institutions/further-information-on-daad-programmes/epos/) funds carefully selected Master's and doctoral degrees at German universities focused on sustainable development, engineering, public health, and governance.

Each participating German course sets its own submission window across late 2026 and early 2027.`,
      eligibilityMarkdown: `* Candidates from DAC-listed developing and emerging countries (including across Sub-Saharan Africa).
* Four-year Bachelor's degree (or equivalent) with above-average academic standing.
* Minimum **two years of relevant professional work experience** after completing the first university degree.`,
      requirementsMarkdown: `* Completed DAAD scholarship application form and Europass-format CV
* Hand-signed letter of motivation addressing development relevance and professional experience
* Employer reference letters, degree certificates, and English/German proficiency certificates`,
      benefitsMarkdown: `Monthly payments of **€992** for Master's candidates (**€1,400** for doctoral scholars), health/accident/liability insurance, and travel allowance.`,
      eligibleCountries: ["Nigeria", "Ghana", "Kenya", "Ethiopia", "Rwanda", "Uganda"],
      eligibleRegions: ["Nigeria", "Africa", "International"],
      disciplines: ["Sustainable Development", "Renewable Energy", "Public Policy", "Agriculture", "Public Health"],
      degreeLevel: "Master's / PhD",
      fundingType: "fully_funded",
      fundingAmount: "€992/month (Master's) / €1,400/month (PhD)",
      workMode: "onsite",
      duration: "12–36 months",
      location: "Germany",
      skills: ["Development Policy", "Project Execution"],
      deadlineType: "rolling",
      deadlineAt: null,
      sourceUrl: "https://www.daad.de/en/information-services-for-higher-education-institutions/further-information-on-daad-programmes/epos/",
      applicationUrl: "https://www.daad.de/en/information-services-for-higher-education-institutions/further-information-on-daad-programmes/epos/",
      verificationStatus: "verified",
      verifiedAt: new Date("2026-11-29T09:00:00Z"),
      verifiedByUserId: adminUserId,
      status: "published",
      isFeatured: true,
      publishedAt: new Date("2026-11-16T09:00:00Z"),
      tagIds: ["tag_nigeria", "tag_africa", "tag_fully_funded", "tag_postgraduate"],
    },
    {
      id: "opp_mastercard_scholars",
      slug: "mastercard-foundation-scholars-program-partner-universities",
      opportunityType: "scholarship",
      title: "Mastercard Foundation Scholars Program (Partner Universities)",
      providerName: "Mastercard Foundation",
      summary:
        "Comprehensive undergraduate and postgraduate funding delivered exclusively through global partner universities across Africa, North America, and Europe.",
      descriptionMarkdown: `The [Mastercard Foundation Scholars Program](https://www.mastercardfdn.org) supports academically talented young leaders—particularly from Africa, displaced communities, and disadvantaged backgrounds—with full tuition, housing, stipends, and leadership programming.

**Important:** The Foundation does **not** process individual applications centrally. Candidates apply directly to participating partner institutions (such as Ashesi, KNUST, Makerere, UCT, University of Pretoria, CMU Africa, ALU, UC Berkeley, McGill, UBC, University of Toronto, Edinburgh, Cambridge, or Sciences Po) within each university's admissions schedule.`,
      eligibilityMarkdown: `* Demonstrated academic excellence paired with financial need and proven community leadership commitment.
* Country, age, and degree level eligibility follows each partner university's published Scholar track.`,
      requirementsMarkdown: `* Direct admission application submitted through an official partner university portal
* Academic transcripts, financial circumstances verification, and leadership essays`,
      benefitsMarkdown: `Comprehensive tuition, accommodation, learning materials, travel, and leadership transition support via partner universities.`,
      eligibleCountries: ["Nigeria", "Ghana", "Kenya", "Rwanda", "South Africa", "Uganda"],
      eligibleRegions: ["Africa", "International"],
      disciplines: ["Engineering", "Public Health", "Computer Science", "Policy", "Agriculture"],
      degreeLevel: "Undergraduate & Master's",
      fundingType: "fully_funded",
      fundingAmount: "Full tuition, housing, stipend & travel",
      workMode: "onsite",
      duration: "1–4 years",
      location: "Partner Universities Worldwide",
      skills: ["Community Leadership", "Academic Excellence"],
      deadlineType: "rolling",
      deadlineAt: null,
      sourceUrl: "https://www.mastercardfdn.org",
      applicationUrl: "https://www.mastercardfdn.org",
      verificationStatus: "verified",
      verifiedAt: new Date("2026-11-27T09:00:00Z"),
      verifiedByUserId: adminUserId,
      status: "published",
      isFeatured: false,
      publishedAt: new Date("2026-11-10T09:00:00Z"),
      tagIds: ["tag_africa", "tag_nigeria", "tag_fully_funded", "tag_undergraduate", "tag_postgraduate"],
    },
    {
      id: "opp_keystone_global_health_2027",
      slug: "keystone-symposia-global-health-travel-awards-2026-2027",
      opportunityType: "grant",
      title: "Keystone Symposia Global Health Travel Awards (2026/2027)",
      providerName: "Grand Challenges / Gates Foundation",
      summary:
        "Travel funding enabling researchers and trainees based in low- and middle-income countries to participate in Keystone Symposia global health scientific meetings.",
      descriptionMarkdown: `Hosted via the [Grand Challenges grants portal](https://gcgh.grandchallenges.org/) with support from the [Gates Foundation](https://www.gatesfoundation.org), these travel awards lower financial barriers for researchers working inside low- and middle-income countries (LMICs) to present findings and collaborate globally.

Applications opened **August 25, 2026** and close **January 9, 2027** (with conference-specific windows extending up to January 19, 2027).`,
      eligibilityMarkdown: `* Researchers, graduate students, and postdoctoral fellows living and working in LMICs (including Nigeria and across Sub-Saharan Africa).
* Research directly aligned with eligible Keystone Symposia global health scientific conference topics.`,
      requirementsMarkdown: `* Scientific abstract submission demonstrating original research
* Confirmation of LMIC institutional affiliation and budget justification`,
      benefitsMarkdown: `Covers economy international airfare, lodging, and scientific symposium registration fees.`,
      eligibleCountries: ["Nigeria", "Kenya", "Ghana", "South Africa", "Uganda"],
      eligibleRegions: ["Africa", "Global"],
      disciplines: ["Global Health", "Infectious Disease", "Public Health", "Biomedical Science"],
      degreeLevel: "Graduate / Postdoctoral / Faculty",
      fundingType: "grant",
      fundingAmount: "Full conference travel, lodging & registration",
      workMode: "onsite",
      duration: "Conference duration",
      location: "International Scientific Meetings",
      skills: ["Scientific Research", "Abstract Presentation"],
      deadlineType: "fixed",
      deadlineAt: new Date("2027-01-09T23:59:00Z"),
      sourceUrl: "https://gcgh.grandchallenges.org/",
      applicationUrl: "https://gcgh.grandchallenges.org/",
      verificationStatus: "verified",
      verifiedAt: new Date("2026-11-28T09:00:00Z"),
      verifiedByUserId: adminUserId,
      status: "published",
      isFeatured: true,
      publishedAt: new Date("2026-11-15T09:00:00Z"),
      tagIds: ["tag_africa", "tag_nigeria", "tag_fully_funded", "tag_postgraduate"],
    },
    {
      id: "opp_tef_entrepreneurship",
      slug: "tony-elumelu-foundation-entrepreneurship-programme",
      opportunityType: "grant",
      title: "Tony Elumelu Foundation (TEF) Entrepreneurship Programme",
      providerName: "Tony Elumelu Foundation",
      summary:
        "Annual pan-African entrepreneurship pipeline offering business training, mentorship, and USD $5,000 in non-refundable seed capital via TEFConnect.",
      descriptionMarkdown: `The [Tony Elumelu Foundation](https://www.tonyelumelufoundation.org) empowers entrepreneurs aged 18+ across all **54 African countries** with structured business management education, mentorship, and **USD $5,000 in non-refundable seed capital**.

Cohort applications traditionally run on [TEFConnect](https://www.tefconnect.com) from **January 1 through March 1** each year.`,
      eligibilityMarkdown: `* African entrepreneur aged 18 or above residing legally in any of the 54 African countries.
* Presenting a scalable business idea or operating startup active for 0–3/5 years.`,
      requirementsMarkdown: `* Online profile and venture proposal submitted directly via TEFConnect during open intake
* Completion of mandatory training modules and due diligence verification for shortlisted pitches`,
      benefitsMarkdown: `**USD $5,000** non-refundable seed capital, business training curriculum, and mentorship across Africa.`,
      eligibleCountries: ["All 54 African Countries", "Nigeria", "Ghana", "Kenya", "South Africa"],
      eligibleRegions: ["Africa", "Nigeria"],
      disciplines: ["Entrepreneurship", "Agriculture", "Technology", "Clean Energy", "Manufacturing"],
      degreeLevel: "Open to All Founders 18+",
      fundingType: "grant",
      fundingAmount: "USD $5,000 non-refundable seed capital",
      workMode: "hybrid",
      duration: "Annual cycle (12-week core track)",
      location: "Pan-African / TEFConnect",
      skills: ["Business Planning", "Financial Literacy"],
      deadlineType: "rolling",
      deadlineAt: null,
      sourceUrl: "https://www.tonyelumelufoundation.org",
      applicationUrl: "https://www.tefconnect.com",
      verificationStatus: "verified",
      verifiedAt: new Date("2026-11-26T09:00:00Z"),
      verifiedByUserId: adminUserId,
      status: "published",
      isFeatured: false,
      publishedAt: new Date("2026-11-11T09:00:00Z"),
      tagIds: ["tag_africa", "tag_nigeria", "tag_founders"],
    },
    {
      id: "opp_outreachy_internships",
      slug: "outreachy-paid-remote-open-source-internships",
      opportunityType: "internship",
      title: "Outreachy Paid Remote Open-Source Internships",
      providerName: "Outreachy / Software Freedom Conservancy",
      summary:
        "Three-month full-time remote internships (30 hrs/week) paying USD $7,000 total stipends to applicants globally from groups underrepresented in tech.",
      descriptionMarkdown: `[Outreachy](https://www.outreachy.org) coordinates twice-yearly paid, mentored remote internships across open-source and open-science organizations in coding, UX design, documentation, data science, and testing.

Mid-Year cohort initial applications open in **early February**, while End-of-Year cohorts open in **late August**.`,
      eligibilityMarkdown: `* Open internationally to applicants aged **18 and over** facing systemic bias or underrepresentation in technology.
* Available for 30 hours per week during the 3-month internship window.
* Must not be a past Outreachy or Google Summer of Code intern.`,
      requirementsMarkdown: `* Initial essay application on outreachy.org during open intake windows
* Recorded public open-source contribution(s) to participating mentor projects`,
      benefitsMarkdown: `**USD $7,000** total internship stipend plus structured open-source engineering mentorship.`,
      eligibleCountries: ["Global", "Nigeria", "Ghana", "Kenya"],
      eligibleRegions: ["Global", "Africa", "Nigeria"],
      disciplines: ["Software Engineering", "Open Source", "Technical Writing", "Data Science", "UX"],
      degreeLevel: "Open / Early-Career",
      fundingType: "stipend",
      fundingAmount: "USD $7,000 total stipend",
      workMode: "remote",
      duration: "3 months (30 hrs/week)",
      location: "Remote Worldwide",
      skills: ["Git", "Python / JavaScript / Rust", "Documentation"],
      deadlineType: "rolling",
      deadlineAt: null,
      sourceUrl: "https://www.outreachy.org",
      applicationUrl: "https://www.outreachy.org",
      verificationStatus: "verified",
      verifiedAt: new Date("2026-11-25T09:00:00Z"),
      verifiedByUserId: adminUserId,
      status: "published",
      isFeatured: false,
      publishedAt: new Date("2026-11-08T09:00:00Z"),
      tagIds: ["tag_remote", "tag_africa", "tag_nigeria", "tag_ai"],
    },
    {
      id: "opp_google_summer_of_code",
      slug: "google-summer-of-code-global-contributor-program",
      opportunityType: "internship",
      title: "Google Summer of Code (GSoC) Open-Source Mentorships",
      providerName: "Google Open Source",
      summary:
        "Annual global mentoring programme pairing contributors 18+ with open-source organizations, awarding PPP-adjusted coding stipends across Small, Medium, and Large tracks.",
      descriptionMarkdown: `[Google Summer of Code](https://summerofcode.withgoogle.com/) welcomes both students and beginner adult contributors to build production open-source software alongside mentoring organizations, with contributor proposals opening in **March** each year.`,
      eligibilityMarkdown: `* Age **18 or older** at registration.
* Open globally to new and beginner open-source contributors (students and non-students alike), with a maximum of two prior GSoC participations.`,
      requirementsMarkdown: `* Public engagement with accepted mentoring open-source organizations
* Technical project proposal selecting Small, Medium, or Large project scope`,
      benefitsMarkdown: `PPP-adjusted contributor stipends (US baseline Small **$1,500**, Medium **$3,000**, Large **$6,000** USD split 45%/55% across evaluations).`,
      eligibleCountries: ["Global", "Nigeria", "Kenya", "Ghana", "South Africa"],
      eligibleRegions: ["Global", "Africa", "Nigeria"],
      disciplines: ["Software Engineering", "AI & Machine Learning", "Cloud Infrastructure"],
      degreeLevel: "Open (18+)",
      fundingType: "stipend",
      fundingAmount: "PPP-adjusted ($1,500–$6,000 US base)",
      workMode: "remote",
      duration: "10–22 weeks",
      location: "Remote Worldwide",
      skills: ["Software Engineering", "Open Source", "Systems Design"],
      deadlineType: "rolling",
      deadlineAt: null,
      sourceUrl: "https://summerofcode.withgoogle.com/",
      applicationUrl: "https://summerofcode.withgoogle.com/",
      verificationStatus: "verified",
      verifiedAt: new Date("2026-11-25T09:00:00Z"),
      verifiedByUserId: adminUserId,
      status: "published",
      isFeatured: false,
      publishedAt: new Date("2026-11-09T09:00:00Z"),
      tagIds: ["tag_remote", "tag_africa", "tag_ai"],
    },
    {
      id: "opp_chevening_2027_archive",
      slug: "chevening-scholarships-2027-2028-archive",
      opportunityType: "scholarship",
      title: "Chevening Scholarships (2027/2028 Cycle — Closed Archive)",
      providerName: "UK Foreign, Commonwealth & Development Office",
      summary:
        "Historical archive reference for the 2027/2028 UK government scholarship cycle, which closed on October 6, 2026. Next intake opens in August 2027.",
      descriptionMarkdown: `Retained in Quill's historical archive so prospective 2028/2029 candidates can review [Chevening](https://www.chevening.org) requirements early. The 2027/2028 portal ran from August 4, 2026 to **October 6, 2026**, with unconditional UK university offers due **July 8, 2027** for shortlisted candidates.`,
      eligibilityMarkdown: `* Citizen of a Chevening-eligible country or territory committed to returning home for at least two years post-award.
* Minimum **two years (2,800 hours)** of post-undergraduate work experience before applying.
* Apply to three eligible one-year UK Master's courses.`,
      requirementsMarkdown: `* Four leadership, networking, study-in-UK, and career-plan essays
* Two referees and unconditional UK university offer by July 8, 2027`,
      benefitsMarkdown: `Full university tuition fees, monthly GBP stipend, travel costs to and from the UK, and arrival/departure allowances.`,
      eligibleCountries: ["Nigeria", "Ghana", "Kenya", "South Africa"],
      eligibleRegions: ["Nigeria", "Africa", "International"],
      disciplines: ["Public Policy", "Law", "Economics", "Climate", "Technology"],
      degreeLevel: "Master's",
      fundingType: "fully_funded",
      fundingAmount: "Full UK tuition + living stipend & airfare",
      workMode: "onsite",
      duration: "12 months",
      location: "United Kingdom",
      skills: ["Public Leadership", "Policy Impact"],
      deadlineType: "fixed",
      deadlineAt: new Date("2026-10-06T12:00:00Z"),
      sourceUrl: "https://www.chevening.org",
      applicationUrl: "https://www.chevening.org",
      verificationStatus: "verified",
      verifiedAt: new Date("2026-10-07T09:00:00Z"),
      verifiedByUserId: adminUserId,
      status: "expired",
      isFeatured: false,
      publishedAt: new Date("2026-08-05T09:00:00Z"),
      tagIds: ["tag_nigeria", "tag_africa", "tag_fully_funded", "tag_postgraduate"],
    },
    {
      id: "opp_mwf_yali_2027_archive",
      slug: "mandela-washington-fellowship-yali-2027-archive",
      opportunityType: "fellowship",
      title: "Mandela Washington Fellowship for Young African Leaders (2027 Cohort — Closed)",
      providerName: "U.S. Department of State (YALI)",
      summary:
        "Historical archive reference for the 2027 Mandela Washington Fellowship cohort, which closed October 13, 2026 with semi-finalist interviews running Nov 2026–Jan 2027.",
      descriptionMarkdown: `The flagship [Mandela Washington Fellowship](https://mandelawashingtonfellowship.org/) brings Sub-Saharan African leaders to US colleges and universities for six-week Leadership Institutes across **Business & Trade**, **Civic Engagement**, and **Public Management**. Applications for the 2027 cohort ran from September 22, 2026 to **October 13, 2026**.`,
      eligibilityMarkdown: `* Citizens and residents of eligible Sub-Saharan African countries (including Nigeria, Kenya, Ghana, and South Africa).
* Typically aged **25–35** (with exceptional applicants aged 21–24 also considered).`,
      requirementsMarkdown: `* Track selection (Business & Trade, Civic Engagement, or Public Management) and leadership record
* Semi-finalist interviews conducted by U.S. Embassies and Consulates (November 2026 – January 2027)`,
      benefitsMarkdown: `Fully sponsored J-1 visa support, international airfare, six-week US university Leadership Institute, and Summit participation.`,
      eligibleCountries: ["Nigeria", "Ghana", "Kenya", "South Africa", "Rwanda", "Uganda"],
      eligibleRegions: ["Africa", "Nigeria"],
      disciplines: ["Business & Trade", "Civic Engagement", "Public Management"],
      degreeLevel: "Leadership Fellowship",
      fundingType: "fully_funded",
      fundingAmount: "Full US program, airfare, housing & stipend",
      workMode: "onsite",
      duration: "6 weeks",
      location: "United States",
      skills: ["Civic Leadership", "Public Administration", "Enterprise Growth"],
      deadlineType: "fixed",
      deadlineAt: new Date("2026-10-13T23:59:00Z"),
      sourceUrl: "https://mandelawashingtonfellowship.org/",
      applicationUrl: "https://yali.state.gov",
      verificationStatus: "verified",
      verifiedAt: new Date("2026-10-14T09:00:00Z"),
      verifiedByUserId: adminUserId,
      status: "expired",
      isFeatured: false,
      publishedAt: new Date("2026-09-23T09:00:00Z"),
      tagIds: ["tag_africa", "tag_nigeria", "tag_fully_funded", "tag_policy"],
    },
  ];

  for (const row of opportunityRows) {
    const { tagIds, ...data } = row;
    await db
      .insert(opportunities)
      .values(data)
      .onConflictDoUpdate({
        target: opportunities.id,
        set: {
          slug: data.slug,
          opportunityType: data.opportunityType,
          title: data.title,
          providerName: data.providerName,
          summary: data.summary,
          descriptionMarkdown: data.descriptionMarkdown,
          eligibilityMarkdown: data.eligibilityMarkdown,
          requirementsMarkdown: data.requirementsMarkdown,
          benefitsMarkdown: data.benefitsMarkdown,
          eligibleCountries: data.eligibleCountries,
          eligibleRegions: data.eligibleRegions,
          disciplines: data.disciplines,
          degreeLevel: data.degreeLevel,
          fundingType: data.fundingType,
          fundingAmount: data.fundingAmount,
          workMode: data.workMode,
          duration: data.duration,
          location: data.location,
          skills: data.skills,
          deadlineType: data.deadlineType,
          deadlineAt: data.deadlineAt,
          sourceUrl: data.sourceUrl,
          applicationUrl: data.applicationUrl,
          verificationStatus: data.verificationStatus,
          verifiedAt: data.verifiedAt,
          status: data.status,
          isFeatured: data.isFeatured,
          publishedAt: data.publishedAt,
        },
      });

    await db
      .delete(opportunityTags)
      .where(eq(opportunityTags.opportunityId, data.id));
    for (const tagId of tagIds) {
      await db
        .insert(opportunityTags)
        .values({ opportunityId: data.id, tagId })
        .onConflictDoNothing();
    }
  }

  await db
    .insert(siteSettings)
    .values({
      key: "general",
      value: {
        siteName: "Quill",
        tagline: "Information that moves you forward.",
        heroHeadline:
          "Verified opportunities, clear reporting, and practical guides in one calm destination.",
        heroSubheadline:
          "Discover source-verified scholarships, grants, internships, fellowships, and factual reporting across Nigeria, Africa, and global institutions.",
        announcementText:
          "Every article and opportunity on Quill cites its verified primary source with direct institutional links.",
        announcementHref: "/opportunities",
        contactEmail: "editorial@quill.ng",
      },
    })
    .onConflictDoNothing();

  console.log(
    `Seed completed: ${contentRows.length} source-verified editorial pieces and ${opportunityRows.length} verified opportunities.`
  );
  if (!adminUserId) {
    console.log(
      `Admin staff account skipped; run create-admin script if needed (ref=${crypto.randomUUID().slice(0, 8)}).`
    );
  }
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  });
