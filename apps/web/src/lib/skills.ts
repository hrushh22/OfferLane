/** The same skill list the crawler reads out of postings (crawler/feed/enrich.py); a test keeps them equal. */
export const SKILLS = [
  "Python", "Java", "JavaScript", "TypeScript", "C++", "C#", "Go", "Rust", "Swift", "Kotlin", "Scala", "SQL",
  "React", "Node.js", "Django", "FastAPI", "AWS", "Azure", "GCP", "Docker", "Kubernetes", "Terraform", "Linux",
  "PyTorch", "TensorFlow", "scikit-learn", "NumPy", "pandas", "CUDA", "LLM", "NLP", "computer vision", "OpenCV",
  "machine learning", "deep learning", "Spark", "Airflow", "Kafka", "dbt", "Snowflake", "Tableau", "Power BI",
  "PostgreSQL", "ROS", "robotics", "FPGA", "Verilog", "PCB", "embedded", "CI/CD", "GraphQL", "statistics",
];

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patterns = new Map<string, RegExp>();

function pattern(skill: string): RegExp {
  let found = patterns.get(skill);
  if (!found) {
    // "Go" is also an English word, so it only counts when written as a language.
    found = skill === "Go" ? /\bGolang\b|(?<=[,/(] )Go(?=[,/)])|\bGo(?=, )/ : new RegExp(`(?<![\\w+#])${escape(skill)}(?![\\w+#])`, skill === "ROS" ? "" : "i");
    patterns.set(skill, found);
  }
  return found;
}

export const mentionsSkill = (text: string, skill: string) => pattern(skill).test(text);

/** Skills named in a text: the shared list, plus any others the caller knows about. */
export function findSkills(text: string, extra: string[] = []): string[] {
  const known = new Map<string, string>();
  for (const skill of [...SKILLS, ...extra]) if (!known.has(skill.toLowerCase())) known.set(skill.toLowerCase(), skill);
  return [...known.values()].filter((skill) => mentionsSkill(text, skill));
}
