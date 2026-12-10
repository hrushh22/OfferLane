export type Kind = "behavioural" | "technical";
export type InterviewType = Kind | "mixed";
export type Mode = "mock" | "final";

export interface Question {
  text: string;
  kind: Kind;
  topic: string; // what on the resume or role it is about
}

/** One planned question with everything the candidate said about it. */
export interface Exchange {
  question: Question;
  answer: string;
  followUp?: string;
  followUpAnswer?: string;
}
