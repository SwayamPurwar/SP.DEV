import { NextResponse } from "next/server";

type GitHubPushEvent = {
  type?: string;
  repo?: { name?: string };
  payload?: { commits?: Array<{ message?: string; sha?: string }>; head?: string; ref?: string; size?: number };
  created_at?: string;
};

const GITHUB_EVENTS_URL = "https://api.github.com/users/swayampurwar/events/public";

export async function GET() {
  try {
    const response = await fetch(GITHUB_EVENTS_URL, {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: 600 },
    });
    if (!response.ok) {
      return NextResponse.json({ error: "GitHub activity is unavailable" }, { status: 502 });
    }

    const events: unknown = await response.json();
    if (!Array.isArray(events)) {
      return NextResponse.json({ error: "Unexpected GitHub response" }, { status: 502 });
    }

    const pushEvent = (events as GitHubPushEvent[]).find((event) => event.type === "PushEvent" && event.repo?.name);
    if (!pushEvent?.repo?.name) return NextResponse.json({ activity: null });

    const commit = pushEvent.payload?.commits?.[0];
    const sha = commit?.sha || pushEvent.payload?.head || "";
    const repo = pushEvent.repo.name;
    return NextResponse.json({
      activity: {
        repo,
        message: commit?.message || "Pushed updates to repository",
        url: sha ? `https://github.com/${repo}/commit/${sha}` : `https://github.com/${repo}`,
        date: pushEvent.created_at || "",
        branch: pushEvent.payload?.ref?.replace("refs/heads/", "") || "main",
        shortSha: sha.slice(0, 7),
        commitCount: pushEvent.payload?.size || 1,
      },
    }, {
      headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=600" },
    });
  } catch {
    return NextResponse.json({ error: "GitHub activity is unavailable" }, { status: 502 });
  }
}
