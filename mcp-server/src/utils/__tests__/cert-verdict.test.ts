import { describe, it, expect } from "vitest";
import { certVerdict, parseCertbot, parseNpmCerts, parseNotAfter } from "../cert-verdict.js";

const NOW = new Date("2026-12-21T12:00:00Z");

describe("certificate verdicts", () => {
  it("parses certbot certificates output", () => {
    const text = [
      "Found the following certs:",
      "  Certificate Name: home.lab",
      "    Domains: home.lab www.home.lab",
      "    Expiry Date: 2027-01-05 10:00:00+00:00 (VALID: 14 days)",
      "  Certificate Name: old.lab",
      "    Domains: old.lab",
      "    Expiry Date: 2026-12-01 10:00:00+00:00 (INVALID: EXPIRED)",
    ].join("\n");
    const certs = parseCertbot(text);
    expect(certs.map((c) => c.domains)).toEqual(["home.lab www.home.lab", "old.lab"]);
    expect(certs[0].expires.toISOString()).toBe("2027-01-05T10:00:00.000Z");
  });

  it("parses NPM expires_on and skips entries without it", () => {
    const json = JSON.stringify([
      { id: 1, nice_name: "grafana", domain_names: ["grafana.home.lab"], expires_on: "2027-03-01 00:00:00" },
      { id: 2 },
    ]);
    const certs = parseNpmCerts(json);
    expect(certs).toHaveLength(1);
    expect(certs[0]).toMatchObject({ domains: "grafana.home.lab", source: "NPM" });
    expect(certs[0].expires.toISOString()).toBe("2027-03-01T00:00:00.000Z");
    expect(parseNpmCerts("not json")).toEqual([]);
  });

  it("parses openssl notAfter", () => {
    const certs = parseNotAfter("notBefore=Dec  1 00:00:00 2026 GMT\nnotAfter=Mar  1 12:00:00 2027 GMT", "example.org");
    expect(certs[0].expires.toISOString()).toBe("2027-03-01T12:00:00.000Z");
  });

  it("sorts by expiry and labels EXPIRED, EXPIRING and OK", () => {
    const text = certVerdict(
      [
        { domains: "ok.lab", expires: new Date("2027-03-01T00:00:00Z"), source: "NPM" },
        { domains: "soon.lab", expires: new Date("2027-01-05T12:00:00Z"), source: "certbot" },
        { domains: "gone.lab", expires: new Date("2026-12-01T12:00:00Z"), source: "certbot" },
      ],
      21,
      NOW,
    );
    expect(text.split("\n")).toEqual([
      "1 EXPIRING, 1 EXPIRED of 3 (warn within 21d)",
      "EXPIRED  gone.lab  expired 20d ago (2026-12-01, certbot)",
      "EXPIRING  soon.lab  15d left (2027-01-05, certbot)",
      "OK  ok.lab  69d left (2027-03-01, NPM)",
    ]);
  });

  it("returns nothing when no certificate could be read", () => {
    expect(certVerdict([], 21, NOW)).toBe("");
  });
});
