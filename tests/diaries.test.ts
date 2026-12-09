import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";

import { api, registerUser } from "./support/api.js";

type TestUser = Awaited<ReturnType<typeof registerUser>>;

async function createDiary(user: TestUser, title = "Day one", content = "Dear diary...") {
  const response = await api()
    .post("/api/diaries")
    .set("authorization", user.auth)
    .send({ title, content });

  expect(response.status).toBe(201);
  return response.body.data.diary as { id: string; title: string; content: string };
}

describe("diary routes require authentication", () => {
  const someId = randomUUID();

  it.each([
    ["post", "/api/diaries"],
    ["get", "/api/diaries"],
    ["get", `/api/diaries/${someId}`],
    ["patch", `/api/diaries/${someId}`],
    ["delete", `/api/diaries/${someId}`]
  ] as const)("%s %s without a token returns 401", async (method, path) => {
    const response = await api()[method](path).send({ title: "t", content: "c" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });
});

describe("diary CRUD for the owner", () => {
  let owner: TestUser;

  beforeEach(async () => {
    owner = await registerUser();
  });

  it("creates a diary (201) with a UUID id", async () => {
    const response = await api()
      .post("/api/diaries")
      .set("authorization", owner.auth)
      .send({ title: "  First entry  ", content: "Today I wrote tests." });

    expect(response.status).toBe(201);
    expect(response.body.data.diary).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      title: "First entry",
      content: "Today I wrote tests.",
      createdAt: expect.any(String),
      updatedAt: expect.any(String)
    });
    expect(response.body.data.diary).not.toHaveProperty("userId");
  });

  it.each([
    ["missing title", { content: "c" }],
    ["blank title", { title: "   ", content: "c" }],
    ["empty content", { title: "t", content: "" }],
    ["title over 200 chars", { title: "a".repeat(201), content: "c" }],
    ["a userId field", { title: "t", content: "c", userId: randomUUID() }]
  ])("rejects %s with 400", async (_label, body) => {
    const response = await api()
      .post("/api/diaries")
      .set("authorization", owner.auth)
      .send(body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("reads a single diary", async () => {
    const diary = await createDiary(owner);
    const response = await api()
      .get(`/api/diaries/${diary.id}`)
      .set("authorization", owner.auth);

    expect(response.status).toBe(200);
    expect(response.body.data.diary).toMatchObject({ id: diary.id, title: "Day one" });
  });

  it("returns 404 for a diary that does not exist", async () => {
    const response = await api()
      .get(`/api/diaries/${randomUUID()}`)
      .set("authorization", owner.auth);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("DIARY_NOT_FOUND");
  });

  it("returns 400 for a malformed id", async () => {
    const response = await api()
      .get("/api/diaries/not-a-uuid")
      .set("authorization", owner.auth);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("updates title and/or content", async () => {
    const diary = await createDiary(owner);

    const response = await api()
      .patch(`/api/diaries/${diary.id}`)
      .set("authorization", owner.auth)
      .send({ content: "Edited." });

    expect(response.status).toBe(200);
    expect(response.body.data.diary).toMatchObject({
      id: diary.id,
      title: "Day one",
      content: "Edited."
    });
  });

  it("rejects an empty update with 400", async () => {
    const diary = await createDiary(owner);
    const response = await api()
      .patch(`/api/diaries/${diary.id}`)
      .set("authorization", owner.auth)
      .send({});

    expect(response.status).toBe(400);
  });

  it("deletes a diary (204), after which it is gone", async () => {
    const diary = await createDiary(owner);

    const deleted = await api()
      .delete(`/api/diaries/${diary.id}`)
      .set("authorization", owner.auth);
    expect(deleted.status).toBe(204);

    const read = await api()
      .get(`/api/diaries/${diary.id}`)
      .set("authorization", owner.auth);
    expect(read.status).toBe(404);
  });
});

describe("GET /api/diaries pagination", () => {
  let owner: TestUser;

  beforeEach(async () => {
    owner = await registerUser();
    for (const n of [1, 2, 3, 4, 5]) {
      await createDiary(owner, `Entry ${n}`);
    }
  });

  it("returns the newest first with defaults page=1, limit=20", async () => {
    const response = await api().get("/api/diaries").set("authorization", owner.auth);

    expect(response.status).toBe(200);
    expect(response.body.data.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 5,
      totalPages: 1
    });
    expect(response.body.data.items.map((d: { title: string }) => d.title)).toEqual([
      "Entry 5",
      "Entry 4",
      "Entry 3",
      "Entry 2",
      "Entry 1"
    ]);
  });

  it("pages through results", async () => {
    const response = await api()
      .get("/api/diaries?page=2&limit=2")
      .set("authorization", owner.auth);

    expect(response.status).toBe(200);
    expect(response.body.data.pagination).toEqual({
      page: 2,
      limit: 2,
      total: 5,
      totalPages: 3
    });
    expect(response.body.data.items.map((d: { title: string }) => d.title)).toEqual([
      "Entry 3",
      "Entry 2"
    ]);
  });

  it.each(["page=0", "limit=0", "limit=101", "page=abc"])(
    "rejects invalid query %s with 400",
    async (query) => {
      const response = await api()
        .get(`/api/diaries?${query}`)
        .set("authorization", owner.auth);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
    }
  );
});

describe("cross-user access is denied", () => {
  let alice: TestUser;
  let bob: TestUser;
  let aliceDiary: { id: string };

  beforeEach(async () => {
    alice = await registerUser();
    bob = await registerUser();
    aliceDiary = await createDiary(alice, "Alice only", "Alice's secret");
  });

  it("does not list another user's diaries", async () => {
    await createDiary(bob, "Bob's entry");
    const response = await api().get("/api/diaries").set("authorization", bob.auth);

    expect(response.body.data.pagination.total).toBe(1);
    expect(response.text).not.toContain("Alice's secret");
  });

  it("returns 404 (not 403) when reading another user's diary", async () => {
    const response = await api()
      .get(`/api/diaries/${aliceDiary.id}`)
      .set("authorization", bob.auth);

    expect(response.status).toBe(404);
    expect(response.text).not.toContain("Alice's secret");
  });

  it("cannot update another user's diary", async () => {
    const response = await api()
      .patch(`/api/diaries/${aliceDiary.id}`)
      .set("authorization", bob.auth)
      .send({ content: "hacked" });

    expect(response.status).toBe(404);

    const check = await api()
      .get(`/api/diaries/${aliceDiary.id}`)
      .set("authorization", alice.auth);
    expect(check.body.data.diary.content).toBe("Alice's secret");
  });

  it("cannot delete another user's diary", async () => {
    const response = await api()
      .delete(`/api/diaries/${aliceDiary.id}`)
      .set("authorization", bob.auth);

    expect(response.status).toBe(404);

    const check = await api()
      .get(`/api/diaries/${aliceDiary.id}`)
      .set("authorization", alice.auth);
    expect(check.status).toBe(200);
  });
});
