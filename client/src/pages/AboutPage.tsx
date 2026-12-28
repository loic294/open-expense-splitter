import { Link } from "react-router-dom";
import logo from "../assets/OpenExpenseSplitterLogo.svg";
import { docsUrl } from "../utils/docs";
import { getWebsiteUrl } from "../utils/authRoutes";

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
