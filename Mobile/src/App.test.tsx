import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import App from "./App";

describe("mobile app", () => {
  it("renders the shell without any login", () => {
    const html = renderToString(
      <MemoryRouter initialEntries={["/admin"]}>
        <App />
      </MemoryRouter>,
    );
    expect(html).toContain("Wabis");
    expect(html).toContain("Catálogo");
    expect(html).not.toContain("Iniciar sesión");
  });
});
