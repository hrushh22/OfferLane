// Generates Zod types (web) and Pydantic models (API) from the JSON Schemas.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { jsonSchemaToZod } from "json-schema-to-zod";

const pkg = join(dirname(fileURLToPath(import.meta.url)), "..");
const api = join(pkg, "..", "..", "services", "api");
const header = "Generated from packages/schema/schemas. Do not edit; run `npm run generate`.";
const names = readdirSync(join(pkg, "schemas"))
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.slice(0, -5))
  .sort();

const pyFiles = [];
for (const name of names) {
  const input = join(pkg, "schemas", `${name}.json`);
  const schema = JSON.parse(readFileSync(input, "utf8"));
  const code = jsonSchemaToZod(schema, { name: `${name}Schema`, module: "esm", type: schema.title });
  writeFileSync(join(pkg, "src", "generated", `${name}.ts`), `// ${header}\n${code.trimEnd()}\n`);

  const output = join(api, "app", "models", `${name}.py`);
  execFileSync(
    "uv",
    ["run", "--project", api, "datamodel-codegen", "--input", input, "--input-file-type", "jsonschema",
      "--output-model-type", "pydantic_v2.BaseModel", "--output", output, "--disable-timestamp",
      "--use-schema-description", "--target-python-version", "3.12", "--custom-file-header", `# ${header}`],
    { stdio: "inherit" },
  );
  pyFiles.push(output);
}
execFileSync("uv", ["run", "--project", api, "ruff", "format", "--config", join(api, "pyproject.toml"), ...pyFiles], {
  stdio: "inherit",
});
writeFileSync(
  join(pkg, "src", "index.ts"),
  `// ${header}\n${names.map((n) => `export * from "./generated/${n}";`).join("\n")}\n`,
);
