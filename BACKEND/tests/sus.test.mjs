import { test } from "node:test";
import assert from "node:assert/strict";
import { susScore, susGrade } from "../netlify/functions/sus.mjs";

test("puntuación SUS estándar", () => {
  assert.equal(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]), 100);
  assert.equal(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5]), 0);
  assert.equal(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3]), 50);
  assert.equal(susScore([4, 2, 4, 2, 5, 1, 4, 2, 4, 2]), 80);
  assert.equal(susScore([4, 2, 4, 2, 4, 2, 4, 2, 4, 3]), 72.5);
  assert.equal(susScore([4, 2, 4]), null);
  assert.equal(susScore([0, 2, 4, 2, 5, 1, 4, 2, 4, 2]), null);
  assert.equal(susGrade(85), "excelente");
  assert.equal(susGrade(70), "bueno");
});
