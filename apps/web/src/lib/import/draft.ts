import type { Draft } from "../resume/parse";

export const draft = (line: number, fields: Partial<Draft> & Pick<Draft, "kind" | "text">): Draft => ({
  title: "",
  organisation: "",
  start: "",
  end: "",
  ...fields,
  line,
});
