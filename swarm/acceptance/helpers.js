import { localDate } from "../../src/streak.js";
export { localDate };
export const T = (s) => `2026-${s}Z`;
export const unc = (o = {}) => ({ kind: "uncertainty", author: "Ann", title: "Can it be done?", detail: "We do not know.", ...o });
export const exp = (about = 1, o = {}) => ({ kind: "experiment", author: "Ann", title: "Try A", detail: "Do A.", about, ...o });
export const res = (about = 2, o = {}) => ({ kind: "result", author: "Ann", detail: "It did.", about, outcome: "worked", ...o });
export const cor = (about = 3, o = {}) => ({ kind: "correction", author: "Ann", detail: "Fix.", about, ...o });
/** Builds a log from [input, at] pairs with the library under test. */
export function build(lib, pairs, project = "Proj") {
  let log = lib.emptyLog(project);
  for (const [i, at] of pairs) log = lib.append(log, i, at);
  return log;
}
export const three = (lib) => build(lib, [[unc(), "2026-11-02T10:00:00.000Z"], [exp(1), "2026-11-03T10:00:00.000Z"], [res(2), "2026-11-04T10:00:00.000Z"]]);
