// Jack is a made-up person. His nine resumes share a core and differ by lane.
const core = `Jack Rivera
jack.rivera@example.com | (555) 010-4477 | github.com/jack-demo

Education
Example State University | Aug 2023 - May 2025
M.S. in Computer Science
Sample Institute of Technology | Aug 2019 - May 2023
B.S. in Electrical Engineering`;

type Spec = [lane: string, role: string, bullets: string[], project: string, projectBullet: string, skills: string];

const specs: Spec[] = [
  ["AI and ML", "Machine Learning Intern", ["Fine-tuned a text classifier that cut manual triage time by 35%", "Built an evaluation pipeline with 1,200 labelled examples"], "Retrieval Assistant", "Built hybrid search with citations over 4,000 pages", "Python, PyTorch, scikit-learn, SQL"],
  ["Deep Learning", "Research Assistant", ["Trained segmentation networks on two GPUs with mixed precision", "Reduced training time by 28% with gradient checkpointing"], "Tiny Diffusion", "Implemented a diffusion model from scratch and logged ablations", "Python, PyTorch, CUDA, NumPy"],
  ["Forward Deployed Engineer", "Solutions Engineering Intern", ["Shipped a customer integration in 3 weeks from first call to launch", "Wrote runbooks that halved support escalations"], "Field Sync", "Built an offline-first sync tool for field crews", "TypeScript, Python, REST APIs, Docker"],
  ["Software Engineering", "Software Engineer Intern", ["Cut p95 API latency from 900 ms to 240 ms by fixing N+1 queries", "Added CI checks that caught 40 regressions before release"], "Ticket Board", "Built a real-time board with WebSockets and Postgres", "TypeScript, React, Go, PostgreSQL"],
  ["Hardware", "Hardware Engineering Intern", ["Designed a four-layer sensor board and brought it up in two revisions", "Automated bench tests, saving 6 hours per build"], "Power Monitor", "Designed a battery monitor with under 20 microamp sleep current", "KiCad, Verilog, C, oscilloscopes"],
  ["Robotics", "Robotics Intern", ["Tuned a motion planner that raised pick success from 82% to 94%", "Wrote ROS 2 nodes for lidar and camera fusion"], "Line Rover", "Built an autonomous rover with obstacle avoidance", "ROS 2, C++, Python, Gazebo"],
  ["Computer Vision", "Computer Vision Intern", ["Improved defect detection recall by 11 points on a factory line", "Quantised a detector to run at 30 frames per second on an edge device"], "Court Tracker", "Tracked players in video with detection and re-identification", "Python, OpenCV, PyTorch, ONNX"],
  ["Data Engineering", "Data Engineering Intern", ["Moved nightly jobs to incremental loads, cutting runtime by 70%", "Added data quality tests to 25 tables"], "Transit Lake", "Built a streaming pipeline for city bus positions", "SQL, Spark, Airflow, Kafka"],
  ["Data Analytics", "Data Analyst Intern", ["Built a churn dashboard used weekly by 4 teams", "Ran an A/B test analysis that changed the signup flow"], "Housing Insights", "Analysed 10 years of rental listings and published the findings", "SQL, Python, Tableau, statistics"],
];

export const jackResumes = specs.map(([lane, role, bullets, project, projectBullet, skills]) => ({
  lane,
  file: `jack-${lane.toLowerCase().replace(/ /g, "-")}.txt`,
  text: `${core}

Experience
${role} | Example Labs | Jun 2024 - Aug 2024
${bullets.map((b) => `• ${b}`).join("\n")}

Projects
${project} | 2024
• ${projectBullet}

Skills
${skills}, Git`,
}));
