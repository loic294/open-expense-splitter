import { Link } from "react-router-dom";
import logo from "../assets/OpenExpenseSplitterLogo.svg";
import { docsUrl } from "../utils/docs";
import { getWebsiteUrl } from "../utils/authRoutes";
import { creator } from "../data/creator";

const source = "https://github.com/loic294/open-expense-splitter";

export default function AboutPage() {
  return (
    <section className="mx-auto max-w-3xl space-y-6 py-6 md:py-10">
      <div className="flex items-center gap-4">
        <img src={logo} alt="" className="h-14 w-16 object-contain" />
        <div>
          <h1 className="text-3xl font-bold tracking-tight">About Open Expense Splitter</h1>
          <p className="mt-2 text-base-content/70">A little less math. A lot more living.</p>
        </div>
      </div>
      <section className="card card-border bg-base-100" aria-labelledby="creator-heading">
        <div className="card-body gap-4">
          <div>
            <p className="text-sm text-base-content/70">Meet the creator</p>
            <h2 id="creator-heading" className="card-title mt-1">{creator.name}</h2>
          </div>
          {creator.bio.map((paragraph) => (
            <p key={paragraph} className="leading-7 text-base-content/70">{paragraph}</p>
          ))}
          <div className="card-actions">
            <a href={creator.website} className="btn btn-primary">Visit my personal website</a>
          </div>
        </div>
      </section>
      <section aria-labelledby="projects-heading" className="space-y-4">
        <div>
          <h2 id="projects-heading" className="text-2xl font-bold">My other open source projects</h2>
          <p className="mt-2 text-base-content/70">More things I'm building, beyond shared expenses.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {creator.projects.map((project) => (
            <article key={project.url} className="card card-border bg-base-100">
              <div className="card-body">
                <h3 className="card-title text-lg">
                  <a href={project.url} className="link link-hover">{project.name}</a>
                </h3>
                <p className="leading-6 text-base-content/70">{project.description}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="card card-border bg-base-100" aria-labelledby="social-heading">
        <div className="card-body gap-4">
          <h2 id="social-heading" className="card-title">Let's connect</h2>
          <p className="text-base-content/70">Follow my projects, photography, and adventures, or just come say hi.</p>
          <nav aria-label="Social profiles" className="flex flex-wrap gap-2">
            {creator.socials.map((social) => (
              <a key={social.url} href={social.url} className="btn btn-outline btn-sm">{social.name}</a>
            ))}
          </nav>
        </div>
      </section>
      <div className="card card-border bg-base-100">
        <div className="card-body">
          <h2 className="card-title">Help, feedback & the project</h2>
          <nav aria-label="About links" className="grid gap-4 py-3 sm:grid-cols-2">
            <a href={docsUrl()} className="link link-hover">Help & documentation</a>
            <a href={getWebsiteUrl()} className="link link-hover">Project website</a>
            <a href={`${source}/discussions/categories/feature-requests`} className="link link-hover">Feature requests</a>
            <a href={source} className="link link-hover">Source on GitHub</a>
            <Link to="/terms" className="link link-hover">Terms of Service</Link>
            <Link to="/privacy" className="link link-hover">Privacy Policy</Link>
            <a href="https://openexpensesplitter.com/contact/" className="link link-hover">Contact</a>
            <a href="https://buymeacoffee.com/loicba" className="link link-hover">Buy me a coffee</a>
          </nav>
          <p className="text-sm leading-6 text-base-content/70">
            © {new Date().getFullYear()} Loïc Bellemare-Alford.
            {" "}Licensed under <a href={`${source}/blob/main/LICENSE`} className="link link-hover">CC BY-NC 4.0</a>.
            {" "}Free to self-host for non-commercial use; your infrastructure costs are your own.
          </p>
        </div>
      </div>
    </section>
  );
}
