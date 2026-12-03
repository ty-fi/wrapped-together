// Whether the floating feedback panel is open. The footer link opens it too.
export const feedbackPanel = $state({ open: false });

export function openFeedback() {
  feedbackPanel.open = true;
}
