import { act, renderHook, waitFor } from "@testing-library/react-native";

import { useAsync } from "../hooks/useAsync";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe("useAsync", () => {
  it("passe de loading à success, puis recharge sur demande", async () => {
    const first = deferred<string>();
    const load = jest
      .fn<Promise<string>, []>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce("deux");
    const { result } = await renderHook(() => useAsync(load, []));
    expect(result.current.status).toBe("loading");
    await act(async () => first.resolve("un"));
    expect(result.current).toMatchObject({ status: "success", data: "un" });
    await act(async () => result.current.reload());
    await waitFor(() => expect(result.current.data).toBe("deux"));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("expose l'erreur", async () => {
    const failure = new Error("échec simulé");
    const { result } = await renderHook(() =>
      useAsync(() => Promise.reject(failure), []),
    );
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error).toBe(failure);
  });

  it("ignore une réponse arrivée après un changement de paramètres", async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const { result, rerender } = await renderHook(
      ({ id }: { id: number }) =>
        useAsync(() => (id === 1 ? first.promise : second.promise), [id]),
      { initialProps: { id: 1 } },
    );
    await rerender({ id: 2 });
    await act(async () => second.resolve("récente"));
    await act(async () => first.resolve("périmée"));
    expect(result.current.data).toBe("récente");
  });
});
