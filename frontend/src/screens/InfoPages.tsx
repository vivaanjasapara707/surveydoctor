import type { ReactNode } from 'react'
import { Button } from '../components/Button'
import { Notice } from '../components/Notice'
import { PageHeader } from '../components/PageHeader'
import { INFO_PAGES, POLICY_DATE, REPOSITORY, type InfoPageId } from '../lib/infoPages'

/** Help, Privacy, Terms or Credits (see lib/infoPages.ts). */
export function InfoPage({ page, onClose }: { page: InfoPageId; onClose: () => void }) {
  return (
    <article className="space-y-8">
      <PageHeader title={INFO_PAGES[page]}>
        {(page === 'privacy' || page === 'terms') && <p>Last changed {POLICY_DATE}.</p>}
      </PageHeader>
      <div className="max-w-measure space-y-8">
        {page === 'help' && <Help />}
        {page === 'privacy' && <Privacy />}
        {page === 'terms' && <Terms />}
        {page === 'credits' && <Credits />}
      </div>
      <Button variant="secondary" onClick={onClose}>
        Back
      </Button>
    </article>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-sub font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="text-signal underline underline-offset-2">
      {children}
    </a>
  )
}

function Help() {
  return (
    <>
      <p>
        SurveyDoctor checks whether survey answers are fit to analyse. It does not decide for you:
        each result is a reason to look closer, and the choice of what to do stays with you. This
        page explains each part of the results in the order they appear.
      </p>

      <Section title="The verdict at the top">
        <p>Each check gets one of four statuses, shown as an icon and a word:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>No concern</strong>: the check found nothing to look at.
          </li>
          <li>
            <strong>Review</strong>: something deserves a closer look before you draw conclusions.
            It does not mean the data is wrong.
          </li>
          <li>
            <strong>Serious concern</strong>: the declared result reverses when some respondents are
            left out (see Robustness).
          </li>
          <li>
            <strong>Not checked</strong>: the check needs something the setup did not give, such as
            an analysis to test.
          </li>
        </ul>
        <p>The verdict at the top is the most serious status among the checks.</p>
      </Section>

      <Section title="What respondents said">
        <p>
          The average of each scale, with and without the respondents flagged by two or more rules,
          how people answered each question, and comparisons between groups (for example by gender)
          when the file has a group column. If the averages barely move when flagged respondents are
          left out, the flags matter little for your conclusions.
        </p>
      </Section>

      <Section title="Careless responding">
        <p>
          Some respondents answer without reading: the same option all the way down, a zigzag, or
          random clicks. SurveyDoctor measures each respondent in several ways:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Longstring</strong>: the longest run of identical answers in a row. Flagged at
            half the questions or more.
          </li>
          <li>
            <strong>Mahalanobis distance</strong>: how unusual the whole pattern of answers is
            compared with everyone else. Flagged when p is below 0.001.
          </li>
          <li>
            <strong>Even-odd consistency</strong>: whether the odd- and even-numbered questions of
            each scale agree. Flagged when the agreement is clearly below 0.30.
          </li>
          <li>
            <strong>Psychometric synonyms</strong>: whether pairs of questions that most people
            answer alike were answered alike. Flagged when clearly below 0.
          </li>
          <li>
            <strong>Person-total correlation</strong>: whether the respondent's answers follow the
            same pattern as everyone else's. Flagged when clearly below 0.
          </li>
          <li>
            <strong>Seconds per question</strong>, when the file has a completion time: flagged
            below 2 seconds per question.
          </li>
          <li>
            <strong>Attention checks</strong>, when you declared them: flagged at one wrong answer.
          </li>
        </ul>
        <p>
          “Clearly below” means 90% sure, allowing for how many answers the value rests on: a value
          from three or four pairs of questions can be low by chance, so it needs to be much lower
          before it counts.
        </p>
        <p>
          Being flagged by one rule is common and often harmless. Being flagged by{' '}
          <strong>two or more rules</strong> is the stronger sign, and the careless-responding check
          asks for review when anyone is. The <strong>composite score</strong> ranks respondents
          within your file from most to least usual; it is a ranking, not a probability.
        </p>
        <Notice kind="note" title="Do not delete people only because they are flagged">
          <p>
            Read the reasons in the flagged list, look at those rows in your file, and use the
            Robustness step to see whether leaving them out changes your result. Report what you
            left out and why.
          </p>
        </Notice>
      </Section>

      <Section title="Reliability">
        <p>
          Whether the questions of each scale measure the same thing.{' '}
          <strong>Cronbach's alpha</strong> runs from 0 to 1; 0.70 or more is commonly treated as
          acceptable, and the check asks for review below it. <strong>McDonald's omega</strong> is a
          second estimate that makes fewer assumptions. The table also shows, for each question, how
          well it fits its scale and what alpha would be without it. A question that fits negatively
          is often reverse-worded (“I am rarely on time” in a punctuality scale) and needs reverse
          scoring in the Scales step.
        </p>
      </Section>

      <Section title="Factor structure">
        <p>
          Whether the answers group into the scales you declared. <strong>KMO</strong> says whether
          the data suits factor analysis at all (the check asks for review below 0.60).{' '}
          <strong>Parallel analysis</strong> suggests how many groups (factors) the data supports,
          by comparing the scree plot with random data. The <strong>loadings</strong> table shows
          how strongly each question belongs to each factor. Each scale should have a factor of its
          own; two scales sharing one factor may be measuring the same thing.
        </p>
      </Section>

      <Section title="Sample size">
        <p>
          The smallest true effect your sample could detect with 80% power at the usual 5% level.
          For example, if it shows d = 0.35 for a two-group comparison, smaller real differences
          could easily go unnoticed. It uses only the sample size, not your results.
        </p>
      </Section>

      <Section title="Robustness">
        <p>
          The analysis you care about (a group comparison or a correlation) run again without the
          flagged respondents, for each way of choosing whom to leave out.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Stable</strong>: the conclusion is the same every time. Report it with
            confidence.
          </li>
          <li>
            <strong>Sensitive</strong>: whether the result is significant depends on whom you leave
            out. Report the result with and without exclusions.
          </li>
          <li>
            <strong>Unstable</strong>: the direction of the result reverses. Do not rely on it
            without finding out why.
          </li>
        </ul>
      </Section>

      <Section title="Data checks, limitations and downloads">
        <p>
          <strong>Data checks</strong> lists what SurveyDoctor found while reading the answers, such
          as blank answers or answers it could not read as numbers. Nothing is removed without being
          listed there. <strong>Limitations</strong> says what the checks cannot tell you about this
          data. <strong>Methods and references</strong> names each method and its source, for your
          methods section. The <strong>report</strong> download holds all of this in one file; the{' '}
          <strong>flags</strong> download lists every respondent with their scores, to open in
          Excel.
        </p>
      </Section>
    </>
  )
}

function Privacy() {
  return (
    <>
      <Notice kind="clear" title="In short">
        <p>
          Your file is analysed and then forgotten. Nothing you upload is stored. There are no
          accounts, cookies, analytics or advertising.
        </p>
      </Notice>

      <Section title="What happens to your file">
        <p>
          When you upload a file, your browser sends it over an encrypted connection (HTTPS) to
          SurveyDoctor's analysis server. The server reads it in memory, works out the results,
          sends them back and keeps nothing: there is no database and no file storage. Because the
          server remembers nothing between requests, the browser sends the file again for each step
          (reading it, running the checks, the robustness check and each download).
        </p>
        <p>
          Columns that look like names or email addresses are left out of the preview and of every
          check, but they are still in the file that is sent. If your file has columns you do not
          need, such as names, emails or student numbers, delete them before uploading.
        </p>
      </Section>

      <Section title="In your browser">
        <p>
          While you work, your file and results live only in this browser tab's memory. Refreshing
          or closing the tab clears them. SurveyDoctor sets no cookies, saves nothing in your
          browser's storage, and loads no third-party scripts, fonts or trackers.
        </p>
      </Section>

      <Section title="Technical logs">
        <p>
          The companies that host SurveyDoctor keep standard technical logs of requests, such as the
          IP address, the time and the address requested, under their own privacy policies. These
          logs do not contain your file or your results. When something goes wrong, the server
          records the kind of error and the address requested, never your data. To share the server
          fairly, it counts each address's requests for one minute; those counts are kept in memory
          and forgotten within two minutes.
        </p>
      </Section>

      <Section title="Where your data is processed">
        <p>
          The website is served by Vercel from its worldwide network. The analysis server runs on
          Render in Singapore. Your file is therefore processed outside India, for the few seconds
          an analysis takes.
        </p>
      </Section>

      <Section title="Your respondents' data">
        <p>
          If your file holds personal data about the people who answered your survey, you remain
          responsible for it under the rules that apply to you, such as India's Digital Personal
          Data Protection Act, 2023, and your institution's ethics requirements. SurveyDoctor uses
          the file only to give you the results you asked for.
        </p>
      </Section>

      <Section title="Questions and changes">
        <p>
          Ask questions about privacy on the project's{' '}
          <Link href={`${REPOSITORY}/issues`}>GitHub issues page</Link>. Do not post survey data or
          personal details there: issues are public. If this policy changes, the date at the top
          changes with it.
        </p>
      </Section>
    </>
  )
}

function Terms() {
  return (
    <>
      <Section title="What SurveyDoctor is">
        <p>
          SurveyDoctor is a free tool that checks the quality of survey responses: careless
          answering, reliability, factor structure and the robustness of a result. Its results are
          statistical indications to help your judgement, not proof that a respondent was careless
          or that a scale is valid.
        </p>
      </Section>

      <Section title="Your responsibilities">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Upload only data you are allowed to use, collected with the consent and approvals your
            study needs.
          </li>
          <li>
            Remove personal details the checks do not need before uploading (see{' '}
            <Link href="#privacy">Privacy</Link>).
          </li>
          <li>
            Decide yourself whether to leave anyone out of your analysis, and report what you left
            out and why.
          </li>
          <li>
            Use the service fairly: do not try to overload it, get around its limits, or break it.
          </li>
        </ul>
      </Section>

      <Section title="No guarantee">
        <p>
          SurveyDoctor is provided as it is, without any warranty. It has limits on file size and on
          how often it can be used, and it may sometimes be slow or unavailable. The methods and
          their sources are listed in each report so that you can check them; checking results that
          matter to you is your responsibility. As far as the law allows, the people who make
          SurveyDoctor are not liable for any loss that comes from using it or its results.
        </p>
      </Section>

      <Section title="Changes">
        <p>
          These terms may change as SurveyDoctor changes. The date at the top shows when they last
          did.
        </p>
      </Section>
    </>
  )
}

function Credits() {
  return (
    <>
      <Section title="Sample data">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Personality questionnaire</strong>: the <span className="font-mono">bfi</span>{' '}
            dataset from the R package <em>psych</em> by William Revelle, with 25 items from the
            International Personality Item Pool, collected by the SAPA project.{' '}
            <Link href="https://CRAN.R-project.org/package=psych">psych on CRAN</Link>.
          </li>
          <li>
            <strong>Course feedback</strong>: Fokoue, E. &amp; Gunduz, N. (2013). Turkiye Student
            Evaluation. UCI Machine Learning Repository,{' '}
            <Link href="https://doi.org/10.24432/C5S02S">doi:10.24432/C5S02S</Link>. Licensed under{' '}
            <Link href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Link>. Changed by
            adding each question's wording as its column header and readable names for the other
            columns; every value is unchanged.
          </li>
        </ul>
      </Section>

      <Section title="Methods">
        <p>
          Each method and its reference are listed under “Methods and references” in the results and
          in the downloaded report.
        </p>
      </Section>

      <Section title="Software">
        <p>SurveyDoctor is built on open-source software, including:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Analysis: pandas, NumPy, SciPy, statsmodels, scikit-learn, pingouin, factor_analyzer,
            matplotlib and openpyxl.
          </li>
          <li>Server: FastAPI, Starlette, Pydantic, Uvicorn and Jinja.</li>
          <li>Website: React, Recharts, Framer Motion, Tailwind CSS and Vite.</li>
          <li>
            Type: IBM Plex Sans and IBM Plex Mono, under the{' '}
            <Link href="https://openfontlicense.org">SIL Open Font License</Link>.
          </li>
        </ul>
        <p>
          The source code is on <Link href={REPOSITORY}>GitHub</Link>.
        </p>
      </Section>
    </>
  )
}
