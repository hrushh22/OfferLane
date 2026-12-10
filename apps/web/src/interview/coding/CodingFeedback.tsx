import { Badge } from "../../components/ui/badge";
import type { CodingReview } from "./review";

const VERDICT = {
  correct: "text-good",
  "partly correct": "text-warn",
  wrong: "text-red-600 dark:text-red-400",
} as const;

export function CodingFeedback({ review }: { review: CodingReview }) {
  return (
    <section aria-label="Code feedback" className="space-y-3 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className={`font-semibold capitalize ${VERDICT[review.verdict]}`}>{review.verdict}</h3>
        <span className="text-muted">Difficulty (LeetCode scale):</span>
        <Badge tone={review.difficulty === "Easy" ? "good" : "warn"}>{review.difficulty}</Badge>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted">Topics:</span>
        {review.topics.map((t) => (
          <Badge key={t}>{t}</Badge>
        ))}
      </div>
      {review.failed.length > 0 && (
        <div>
          <h4 className="font-medium">Failed tests</h4>
          <ul className="list-disc pl-5 text-xs text-muted">
            {review.failed.map((f) => (
              <li key={f} className="break-all">{f}</li>
            ))}
          </ul>
        </div>
      )}
      <p>
        <span className="font-medium">Your code:</span> {review.yourComplexity === "not known yet" ? "not known yet." : `about ${review.yourComplexity} (rough estimate).`}{" "}
        <span className="font-medium">Best:</span> time {review.bestComplexity.time}, space {review.bestComplexity.space}.
      </p>
      <p>
        <span className="font-medium">A strong solution:</span> {review.approach}
      </p>
      <ul className="list-disc pl-5 text-muted">
        {review.advice.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
    </section>
  );
}
