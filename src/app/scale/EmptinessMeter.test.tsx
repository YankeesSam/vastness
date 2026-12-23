import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AU_KM } from "../../core/constants";
import { compare, EmptinessMeter } from "./EmptinessMeter";

// T-293 (VN-INF-026): the emptiness meter's line and comparison.

afterEach(cleanup);
const place = (au: number, airId: number | null = null, heightKm = 0) => ({
  ok: true,
  sun: new Float64Array([au * AU_KM, 0, 0]),
  airId,
  heightKm,
});

describe("emptiness meter", () => {
  it("VN-INF-026: the solar wind near Earth against air and the best vacuum", () => {
    const { container } = render(<EmptinessMeter place={place(1)} />);
    expect(container.querySelector("summary")!.textContent).toBe("Around the camera 4.9 per cm³");
    expect(container.textContent).toContain("usual 5 per cm³"); // no measurement loaded, and it says so
    expect(container.textContent).toContain("5.1 × 10¹⁸ times fewer than air at sea level");
    expect(container.textContent).toContain("20 times fewer than the best laboratory vacuum");
  });

  it("VN-INF-026: in an atmosphere, and past the heliopause", () => {
    const { container } = render(<EmptinessMeter place={place(1, 399, 8.5)} />);
    expect(container.querySelector("details")!.dataset.emptiness).toBe("air");
    expect(container.textContent).toContain("Earth's atmosphere");
    cleanup();
    const far = render(<EmptinessMeter place={place(5000)} />).container;
    expect(far.querySelector("summary")!.textContent).toContain("0.1 per cm³");
  });

  it("VN-INF-026: nothing is shown while the camera's place is unknown", () => {
    expect(render(<EmptinessMeter place={{ ...place(1), ok: false }} />).container.innerHTML).toBe("");
    expect(compare(100, 100)).toBe("about as many as");
    expect(compare(200, 100)).toBe("2 times more than");
  });
});
