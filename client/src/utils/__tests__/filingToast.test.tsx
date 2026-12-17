import React from "react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { render, within } from "../test-utils";
import { showFiledToast } from "../filingToast";

jest.mock("sonner", () => ({ toast: { custom: jest.fn(), dismiss: jest.fn() } }));

describe("showFiledToast", () => {
    beforeEach(() => jest.clearAllMocks());

    it("shows a compact filed notice with an undo action", async () => {
        const undo = jest.fn();
        showFiledToast("Dinner · Dining", undo);

        const renderToast = (toast.custom as jest.Mock).mock.calls[0][0];
        const { container } = render(renderToast("filed-toast"));
        expect(within(container).getByText("Filed")).toBeInTheDocument();
        expect(within(container).getByText("Dinner · Dining")).toBeInTheDocument();
        await userEvent.click(within(container).getByRole("button", { name: "Undo" }));

        expect(undo).toHaveBeenCalledTimes(1);
        expect(toast.dismiss).toHaveBeenCalledWith("filed-toast");
    });
});
