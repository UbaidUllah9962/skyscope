import type { Metadata } from "next";
import Link from "next/link";
import { assumptions, madScale, outlierMinimum } from "@/lib/analysis";
import { exampleId, objectPath } from "@/lib/object-id";
import { maxRadius } from "@/lib/sky";
import { surveys } from "@/lib/sky-viewer";

export const metadata: Metadata = {
  title: "About",
  description:
    "Where SkyScope’s measurements come from, what the terms mean, what is missing, how the numbers are calculated and who to credit.",
};

const sections = [
  ["data", "Where the data comes from"],
  ["terms", "What the terms mean"],
  ["coverage", "What may be missing"],
  ["methods", "How the numbers are calculated"],
  ["credits", "Credits and privacy"],
] as const;
type Id = (typeof sections)[number][0];

// Average wavelengths in nanometers, rounded, from the SVO Filter Profile
// Service: https://svo2.cab.inta-csic.es/theory/fps/index.php?gname=LSST
const filters = [
  ["u", 370, "Near ultraviolet"],
  ["g", 480, "Blue to green"],
  ["r", 625, "Orange to red"],
  ["i", 755, "Deep red to near infrared"],
  ["z", 870, "Near infrared"],
  ["y", 975, "Near infrared"],
] as const;

function Section({ id, children }: { id: Id; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{sections.find(([key]) => key === id)![1]}</h2>
      {children}
    </section>
  );
}
function Out({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

export default function About() {
  return (
    <main id="main" className="wrap discover about">
      <h1>About SkyScope</h1>
      <p className="intro">
        SkyScope shows how the brightness of objects in the sky has changed,
        using public alerts from the Vera C. Rubin Observatory. To see one,{" "}
        <Link href={objectPath(exampleId)} prefetch={false}>
          open the example object
        </Link>
        .
      </p>
      <nav className="contents" aria-label="On this page">
        {sections.map(([id, title]) => (
          <a key={id} href={"#" + id}>
            {title}
          </a>
        ))}
      </nav>

      <Section id="data">
        <p>
          Rubin compares each new image of the sky with an older reference image
          of the same place. When something has changed or moved, it sends out
          an{" "}
          <Out href="https://rubinobservatory.org/explore/how-rubin-works/alerts">
            alert
          </Out>
          . These alerts are public. Services called brokers collect them, add
          information and pass them on.
        </p>
        <p>
          SkyScope gets its measurements and small telescope images from one of
          those brokers, <Out href="https://fink-broker.org/">Fink</Out>. It
          asks Fink when you open or search for something, and it may reuse a
          recent answer. If Fink can’t be reached, you may see the last answer
          with a notice that the data is older. Each object page shows when its
          data was retrieved.
        </p>
      </Section>

      <Section id="terms">
        <dl>
          <dt>Object</dt>
          <dd>
            One place in the sky where Rubin has detected a change. Each object
            has a long ID, and its alerts are grouped under it.
          </dd>
          <dt>Difference flux</dt>
          <dd>
            How much more or less light there is than in the reference image. A
            negative value means less light. It isn’t the object’s total
            brightness.
          </dd>
          <dt>Nanojansky (nJy)</dt>
          <dd>The unit used here for light received from the sky.</dd>
          <dt>Uncertainty</dt>
          <dd>
            How far off a measurement could reasonably be, as reported by Rubin.
            The error bars on the chart show it.
          </dd>
          <dt>Science, template and difference images</dt>
          <dd>
            The new image, the reference image, and what is left after
            subtracting the reference from the new one.
          </dd>
          <dt>MJD (TAI)</dt>
          <dd>
            Modified Julian Date, a running count of days that astronomers use
            instead of calendar dates. TAI is atomic time, which runs 37 seconds
            ahead of UTC.
          </dd>
          <dt>Day zero</dt>
          <dd>
            The object’s first returned measurement in any filter. Charts count
            days from there.
          </dd>
          <dt>Forced reading</dt>
          <dd>
            A measurement at an object’s fixed position in an image, whether or
            not anything was detected there. The chart can show them as hollow
            dots. They are separate from the alert measurements and can differ
            from them, so SkyScope keeps them out of the comparison and the
            statistics. Fink has none from before February 17, 2026.
          </dd>
          <dt>Filter</dt>
          <dd>
            A piece of coated glass in the telescope’s camera that lets through
            one range of wavelengths. Compare measurements within one filter,
            because an object can have a different brightness in each.
          </dd>
        </dl>
        <table>
          <caption>Rubin’s six filters</caption>
          <thead>
            <tr>
              <th scope="col">Filter</th>
              <th scope="col">Average wavelength</th>
              <th scope="col">Light</th>
            </tr>
          </thead>
          <tbody>
            {filters.map(([name, wavelength, light]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>about {wavelength} nm</td>
                <td>{light}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section id="coverage">
        <ul>
          <li>
            <strong>Gaps don’t mean nothing happened.</strong> A gap in a chart
            means Fink returned no measurement for those days. The object may
            have stayed steady, or the telescope may not have been looking.
          </li>
          <li>
            <strong>Alerts favor change.</strong> They are sent when something
            looks different, so they aren’t an even record of an object’s
            brightness.
          </li>
          <li>
            <strong>Discover is a sample.</strong>{" "}
            <Link href="/discover" prefetch={false}>
              Discover
            </Link>{" "}
            shows up to 50 recent alerts from one Fink feed. They can all come
            from the same moment of observing, so don’t read the number as a
            count of discoveries. <strong>Rank by change</strong> orders only
            that sample, and a large change isn’t a sign of a discovery.
          </li>
          <li>
            <strong>The map covers small circles.</strong> The{" "}
            <Link href="/map" prefetch={false}>
              sky map
            </Link>{" "}
            searches up to {maxRadius} arcseconds around a point and uses the
            latest alert of each object. Its background is an older survey, not
            a Rubin image.
          </li>
          <li>
            <strong>Some objects are not what they seem.</strong> Fink reports
            that nearby alerts can carry different IDs, that many alerts follow
            the spikes of light around bright stars, and that known asteroids
            were released as ordinary objects until February 20, 2026. See{" "}
            <Out href="https://doc.lsst.fink-broker.org/data/issues/">
              Fink’s list of known issues
            </Out>
            .
          </li>
        </ul>
        <p>
          SkyScope doesn’t say what an object is or why it changed. A difference
          between two measurements can’t settle either question.
        </p>
      </Section>

      <Section id="methods">
        <p>
          The flux values are Rubin’s own, passed on by Fink. SkyScope skips
          rows it can’t read and says how many. Everything below is calculated
          from the rest, and appears under <strong>Analyze</strong> on an object
          page.
        </p>
        <dl>
          <dt>Change from A to B</dt>
          <dd>
            The later flux minus the earlier flux. The rate divides this by the
            days between them.
          </dd>
          <dt>Uncertainty of the change</dt>
          <dd>
            √(sA² + sB²), where sA and sB are the two reported uncertainties.
            The standardized change is the change divided by this.
          </dd>
          <dt>Weighted mean</dt>
          <dd>
            An average where each measurement counts by 1 ÷ s², so precise ones
            count more. Measurements without an uncertainty are left out.
          </dd>
          <dt>Scaled deviation</dt>
          <dd>
            The typical distance from the median, multiplied by {madScale} so it
            can be compared with a standard deviation.
          </dd>
          <dt>Unusual readings</dt>
          <dd>
            Measurements far from the median, counted in scaled deviations. This
            check is off until you choose it and needs at least {outlierMinimum}{" "}
            measurements. It only marks them. Nothing is removed unless you ask.
          </dd>
        </dl>
        <p>Keep these limits in mind:</p>
        <ul>
          {assumptions.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </Section>

      <Section id="credits">
        <p>
          SkyScope is an independent project. It isn’t run or endorsed by the
          organizations below.
        </p>
        <dl>
          <dt>Measurements and telescope images</dt>
          <dd>
            <Out href="https://rubinobservatory.org/">
              Vera C. Rubin Observatory
            </Out>{" "}
            alerts, through the{" "}
            <Out href="https://fink-broker.org/">Fink broker</Out>.
          </dd>
          <dt>Sky map viewer</dt>
          <dd>
            <Out href="https://aladin.cds.unistra.fr/">Aladin Lite</Out> by the
            Strasbourg Astronomical Data Center (CDS), under the LGPL 3.0 or
            later.
          </dd>
          {surveys.map(({ id, name, credit, taken }) => (
            <div key={id}>
              <dt>{name} background</dt>
              <dd>
                {credit} Photographed {taken}. CDS shares its map version under
                the ODbL 1.0. For the original photographs, see the{" "}
                <Out href="https://archive.stsci.edu/dss/copyright.html">
                  copyright holders
                </Out>
                .
              </dd>
            </div>
          ))}
          <dt>Filter wavelengths</dt>
          <dd>
            <Out href="https://svo2.cab.inta-csic.es/theory/fps/index.php?gname=LSST">
              SVO Filter Profile Service
            </Out>
            .
          </dd>
          <dt>SkyScope’s code</dt>
          <dd>
            MIT license. It covers the code only. Check each provider’s terms
            before you republish data or images.
          </dd>
        </dl>
        <p>
          SkyScope has no accounts, sets no cookies and doesn’t track visits.
          Its server sends your searches to Fink. On the sky map, your browser
          also downloads the background directly from CDS, which can see your IP
          address and the part of the sky you view.
        </p>
      </Section>
    </main>
  );
}
