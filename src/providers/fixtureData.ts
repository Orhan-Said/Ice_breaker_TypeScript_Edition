import type { Post, Profile } from "../types.js";

/**
 * Invented people for fixture mode. None of them is a real person; the
 * profile URLs and handles use made-up slugs and every record is marked
 * `fictional: true` so the page can label it.
 */
export interface FixturePerson {
  profile: Profile;
  xUsername: string;
  posts: Post[];
}

function avatar(initials: string, background: string): string {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240' viewBox='0 0 240 240'>` +
    `<rect width='240' height='240' fill='${background}'/>` +
    `<text x='50%' y='54%' text-anchor='middle' dominant-baseline='middle' ` +
    `font-family='system-ui, sans-serif' font-size='88' fill='white'>${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const FIXTURE_PEOPLE: readonly FixturePerson[] = [
  {
    profile: {
      fullName: "Ada Sample",
      profileUrl: "https://www.linkedin.com/in/ada-sample-fictional",
      headline: "Data engineer who builds pipelines for river-level sensors",
      summary:
        "Fictional person for fixture mode. Builds pipelines that turn river-level sensor readings into flood alerts.",
      location: "Rotterdam, Netherlands",
      pictureUrl: avatar("AS", "#2f6f73"),
      experience: [
        { title: "Senior Data Engineer", company: "Example Waterworks", period: "2021 to now" },
        { title: "Data Engineer", company: "Sample Analytics", period: "2017 to 2021" },
      ],
      education: [{ school: "Example University of Technology", degree: "MSc", field: "Hydrology" }],
      skills: ["Python", "Stream processing", "Time series"],
      fictional: true,
    },
    xUsername: "ada_sample_fx",
    posts: [
      {
        text: "Our flood alert pipeline now runs on 40 sensors. The hard part was not the code, it was the calibration sheets.",
        url: "https://x.com/ada_sample_fx/status/1001",
      },
      {
        text: "Weekend project: a sourdough starter log in a spreadsheet. It has better uptime than some of my jobs.",
        url: "https://x.com/ada_sample_fx/status/1002",
      },
      {
        text: "Giving a short talk on time series gaps at the local data meetup next month.",
        url: "https://x.com/ada_sample_fx/status/1003",
      },
    ],
  },
  {
    profile: {
      fullName: "Theo Fixture",
      profileUrl: "https://www.linkedin.com/in/theo-fixture-fictional",
      headline: "Product designer for public transport apps",
      summary:
        "Fictional person for fixture mode. Designs trip planners and ticketing flows, and tests them on real buses.",
      location: "Porto, Portugal",
      pictureUrl: avatar("TF", "#7a4b8c"),
      experience: [
        { title: "Lead Product Designer", company: "Sample Transit Co", period: "2022 to now" },
        { title: "UX Designer", company: "Placeholder Studio", period: "2018 to 2022" },
      ],
      education: [{ school: "Example School of Design", degree: "BA", field: "Interaction Design" }],
      skills: ["User research", "Prototyping", "Accessibility"],
      fictional: true,
    },
    xUsername: "theo_fixture",
    posts: [
      {
        text: "Tested the new ticket screen on the 6:40 bus. Gloves broke two of our tap targets. Back to the drawing board.",
        url: "https://x.com/theo_fixture/status/2001",
      },
      {
        text: "Finished my first 10 km run along the river. Slow, but done.",
        url: "https://x.com/theo_fixture/status/2002",
      },
    ],
  },
];

export const FIXTURE_NAMES: readonly string[] = FIXTURE_PEOPLE.map((p) => p.profile.fullName);
