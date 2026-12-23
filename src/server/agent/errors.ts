export class ToolError extends Error {
  readonly code = "tool_error";
  readonly status = 422;

  constructor(message: string) {
    super(message);
    this.name = "ToolError";
  }
}

export class AskRequiredError extends ToolError {
  readonly askOptions: string[];
  readonly askQuestion?: string;

  constructor(message: string, askOptions: string[], askQuestion?: string) {
    super(message);
    this.name = "AskRequiredError";
    this.askOptions = askOptions;
    this.askQuestion = askQuestion;
  }
}

export class ToolInputError extends Error {
  readonly code = "invalid_input";
  readonly status = 400;

  constructor(message: string) {
    super(message);
    this.name = "ToolInputError";
  }
}

export class AgentForbiddenError extends Error {
  readonly code = "forbidden";
  readonly status = 403;

  constructor(message = "This token does not have access to that tool.") {
    super(message);
    this.name = "AgentForbiddenError";
  }
}

export class AgentUnauthorizedError extends Error {
  readonly code = "unauthorized";
  readonly status = 401;

  constructor(message = "Invalid or missing credentials.") {
    super(message);
    this.name = "AgentUnauthorizedError";
  }
}

export class AgentNotFoundError extends Error {
  readonly code = "not_found";
  readonly status = 404;

  constructor(message = "Not found.") {
    super(message);
    this.name = "AgentNotFoundError";
  }
}

export class AgentRateLimitError extends Error {
  readonly code = "rate_limited";
  readonly status = 429;
  readonly retryAfterMs: number;

  constructor(retryAfterMs: number, message = "Too many requests. Try again shortly.") {
    super(message);
    this.name = "AgentRateLimitError";
    this.retryAfterMs = retryAfterMs;
  }
}

export class AgentConflictError extends Error {
  readonly code: string;
  readonly status = 409;

  constructor(message: string, code = "conflict") {
    super(message);
    this.name = "AgentConflictError";
    this.code = code;
  }
}

export type AmbiguousCandidate = { id: string; label: string };

export class AmbiguousError extends Error {
  readonly code = "ambiguous";
  readonly status = 200;
  readonly field: string;
  readonly query: string;
  readonly candidates: AmbiguousCandidate[];

  constructor(field: string, query: string, candidates: AmbiguousCandidate[]) {
    super(`More than one match for ${field} "${query}".`);
    this.name = "AmbiguousError";
    this.field = field;
    this.query = query;
    this.candidates = candidates;
  }
}
