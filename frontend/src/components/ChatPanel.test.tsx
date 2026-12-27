import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { apiError, mockApi, type Reply, type Routes } from "@/test/fixtures";
import { ChatPanel } from "./ChatPanel";

const noActions = { trades: [], watchlist_changes: [] };

async function setup(routes: Routes = {}, messages: unknown[] = []) {
  const fetchMock = mockApi({ "GET /api/chat": () => ({ body: { messages } }), ...routes });
  const onActions = vi.fn();
  render(<ChatPanel open onActions={onActions} onClose={vi.fn()} />);
  await waitFor(() => expect(screen.queryByText("Loading conversation…")).not.toBeInTheDocument());
  return { fetchMock, onActions, user: userEvent.setup() };
}

describe("ChatPanel", () => {
  it("restores the conversation with its actions", async () => {
    await setup({}, [
      { id: "1", role: "user", content: "buy", actions: null },
      {
        id: "2",
        role: "assistant",
        content: "**Done**",
        actions: { trades: [{ ticker: "AAPL", side: "buy", quantity: 1, status: "executed", price: 190.1 }], watchlist_changes: [] },
      },
    ]);
    expect(screen.getByTestId("chat-message-user")).toHaveTextContent("buy");
    expect(within(screen.getByTestId("chat-message-assistant")).getByText("Done").tagName).toBe("STRONG");
    expect(screen.getByTestId("chat-action")).toHaveTextContent("Bought 1 AAPL at $190.10");
  });

  it("shows a loading state, then the reply with executed and failed actions", async () => {
    let answer!: (reply: Reply) => void;
    const { user, onActions } = await setup({
      "POST /api/chat": () => new Promise<Reply>((resolve) => (answer = resolve)),
    });
    await user.type(screen.getByTestId("chat-input"), "do things{Enter}");
    expect(screen.getByTestId("chat-loading")).toBeInTheDocument();
    expect(screen.getByTestId("chat-message-user")).toHaveTextContent("do things");
    expect(screen.getByTestId("chat-send")).toBeDisabled();

    answer({
      body: {
        message: "Here you go",
        actions: {
          trades: [
            { ticker: "TSLA", side: "buy", quantity: 999, status: "failed", error: { code: "insufficient_cash", message: "Not enough cash." } },
          ],
          watchlist_changes: [{ ticker: "PYPL", action: "add", status: "executed" }],
        },
      },
    });
    expect(await screen.findByTestId("chat-message-assistant")).toHaveTextContent("Here you go");
    expect(screen.queryByTestId("chat-loading")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("chat-message-user")).toHaveLength(1);
    const [added, failed] = screen.getAllByTestId("chat-action");
    expect(added).toHaveAttribute("data-status", "executed");
    expect(added).toHaveTextContent("Added PYPL to watchlist");
    expect(failed).toHaveAttribute("data-status", "failed");
    expect(failed).toHaveTextContent("Could not buy 999 TSLA");
    expect(failed).toHaveTextContent("Not enough cash.");
    expect(onActions).toHaveBeenCalledOnce();
  });

  it("shows the error and gives the text back when a message fails", async () => {
    const { user } = await setup({ "POST /api/chat": () => apiError(502, "llm_error", "The assistant is unavailable.") });
    await user.type(screen.getByTestId("chat-input"), "fail");
    await user.click(screen.getByTestId("chat-send"));
    expect(await screen.findByTestId("chat-error")).toHaveTextContent("The assistant is unavailable.");
    expect(screen.getByTestId("chat-input")).toHaveValue("fail");
    expect(screen.queryByTestId("chat-message-user")).not.toBeInTheDocument();
  });

  it("does not refresh the portfolio when there were no actions", async () => {
    const { user, onActions } = await setup({
      "POST /api/chat": () => ({ body: { message: "Hello", actions: noActions } }),
    });
    await user.type(screen.getByTestId("chat-input"), "hi{Enter}");
    await screen.findByTestId("chat-message-assistant");
    expect(onActions).not.toHaveBeenCalled();
  });

  it("never renders HTML, scripts or remote images from a reply", async () => {
    const content = '<img src="x" onerror="alert(1)"> <script>alert(1)</script> ![a](https://example.com/a.png) [b](javascript:alert(1))';
    await setup({}, [{ id: "1", role: "assistant", content, actions: noActions }]);
    const reply = screen.getByTestId("chat-message-assistant");
    expect(reply.querySelector("img, script")).toBeNull();
    expect(reply.querySelector("a")?.getAttribute("href") ?? "").not.toContain("javascript");
  });
});
