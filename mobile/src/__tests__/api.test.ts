import { catalogApi } from "../api/catalog";
import { ApiError, request } from "../api/client";

type Call = [string, RequestInit];

function reply(status: number, body?: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) throw new SyntaxError("corps vide");
      return body;
    },
  } as Response;
}

const original = globalThis.fetch;
let fetchMock: jest.Mock<Promise<Response>, Call>;

beforeEach(() => {
  fetchMock = jest.fn<Promise<Response>, Call>(async () => reply(200, {}));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = original;
});

describe("request", () => {
  it("envoie la méthode, le corps JSON, le jeton et la clé d'idempotence", async () => {
    fetchMock.mockResolvedValueOnce(reply(201, { id: "o1" }));
    const result = await request<{ id: string }>("/checkout", {
      method: "POST",
      body: { a: 1 },
      token: "jeton-simule",
      idempotencyKey: "cle-simulee",
    });
    expect(result).toEqual({ id: "o1" });
    const [url, init] = fetchMock.mock.calls[0] as Call;
    expect(url).toMatch(/\/checkout$/);
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"a":1}');
    expect(init.headers).toEqual({
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: "Bearer jeton-simule",
      "Idempotency-Key": "cle-simulee",
    });
  });

  it("n'envoie ni corps ni Content-Type pour un GET", async () => {
    await request("/products", { params: { page: 2 } });
    const [url, init] = fetchMock.mock.calls[0] as Call;
    expect(url).toMatch(/\/products\?page=2$/);
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
    expect(init.headers).toEqual({ Accept: "application/json" });
  });

  it("retourne undefined pour une réponse 204", async () => {
    fetchMock.mockResolvedValueOnce(reply(204));
    await expect(
      request("/cart/items/1", { method: "DELETE" }),
    ).resolves.toBeUndefined();
  });

  it("reprend le code d'erreur de l'API, sinon le statut HTTP", async () => {
    fetchMock.mockResolvedValueOnce(
      reply(409, { detail: { code: "insufficient_stock" } }),
    );
    await expect(request("/checkout")).rejects.toMatchObject({
      status: 409,
      code: "insufficient_stock",
    });
    fetchMock.mockResolvedValueOnce(reply(502));
    await expect(request("/checkout")).rejects.toMatchObject({
      status: 502,
      code: "http_502",
    });
  });

  it("signale une API injoignable par le statut 0", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Network request failed"));
    const error = await request("/products").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: "network_error" });
  });
});

describe("catalogApi", () => {
  it("demande les produits triés par nouveauté par défaut", async () => {
    await catalogApi.products();
    expect(fetchMock.mock.calls[0]?.[0]).toMatch(
      /\/products\?page=1&size=20&sort=newest&lang=fr$/,
    );
  });

  it("transmet la page, la catégorie, le tri et la langue", async () => {
    await catalogApi.products({
      page: 3,
      categoryId: "c1",
      sort: "price_asc",
      lang: "en",
    });
    expect(fetchMock.mock.calls[0]?.[0]).toMatch(
      /\/products\?page=3&size=20&sort=price_asc&lang=en&category_id=c1$/,
    );
  });

  it("nettoie la recherche et encode les identifiants", async () => {
    await catalogApi.search("  marteau  ");
    await catalogApi.availability("a/b");
    expect(fetchMock.mock.calls[0]?.[0]).toMatch(
      /\/search\?q=marteau&page=1&size=20$/,
    );
    expect(fetchMock.mock.calls[1]?.[0]).toMatch(
      /\/products\/a%2Fb\/availability$/,
    );
  });
});
