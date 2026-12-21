---
name: testing
description: Write, review, and refactor frontend and backend unit and integration tests. Use the same scenario and naming guidance when reviewing or structuring Playwright journeys.
---

# Testing

Write for the person scanning the test report and the person reading a failure.
The report should explain which behaviour broke. The body should show the
starting state, the action, and the evidence for the outcome.

Name conditions and outcomes in the language of the feature. Include a fixture
name in a title only when that name matters to the behaviour.

## Tell the story

Prefer Given, When and Then across `describe` and `it` blocks.
Start with Given when context matters, or When for simple
interactions. Keep each phrase short and meaningful.

## Readability and performance

Make tests easy to read first and fast to run second.
Keep related checks together and consider the cost of repeating
work as the test suite grows.

When restructuring a suite, account for each existing check and run the
affected tests. Check the names in the report as well as the result.

## Choose the reference

- For frontend tests, read [frontend examples](references/frontend.md).
  It covers component and integration tests, Playwright journeys, and
  accessibility testing.
- For backend tests, read [backend examples](references/backend.md).
  It covers unit and integration tests, including fixture setup and API contracts.
- For changes that touch both layers, read both references.
