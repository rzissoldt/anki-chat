import { beforeEach, describe, expect, it, vi } from "vitest";

const { classifyPracticeDirection } = vi.hoisted(() => ({
  classifyPracticeDirection: vi.fn(),
}));

vi.mock("@/lib/chat/classify-practice-direction", () => ({ classifyPracticeDirection }));

import { POST } from "./route";

describe("POST /api/practice/direction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns classified direction", async () => {
    classifyPracticeDirection.mockResolvedValue("production");

    const request = new Request("http://localhost/api/practice/direction", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", parts: [{ type: "text", text: "3 sätze" }] }],
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ direction: "production" });
  });

  it("rejects empty bodies", async () => {
    const request = new Request("http://localhost/api/practice/direction", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    expect(classifyPracticeDirection).not.toHaveBeenCalled();
  });

  it("returns null direction when classification fails open", async () => {
    classifyPracticeDirection.mockResolvedValue(null);

    const request = new Request("http://localhost/api/practice/direction", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "assistant", parts: [{ type: "text", text: "1. Hi." }] }],
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ direction: null });
  });
});
