export const interruptionSentence = "[Request interrupted by user]";

export const interruptionToolSentence =
  "[Request interrupted by user for tool use]";

export const interruptionRefusal =
  "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

export function interruptionNote(sentence: string): unknown {
  return { role: "user", content: [{ type: "text", text: sentence }] };
}

export function interruptionResult(
  toolUse: string,
  content: string = interruptionRefusal,
): unknown {
  return {
    role: "user",
    content: [
      { type: "tool_result", content, is_error: true, tool_use_id: toolUse },
    ],
  };
}

export const fillerModel = "<synthetic>";

export const fillerSentence = "No response requested.";

export const fillerRefusedSentence =
  "There's an issue with the selected model (claude-no-such-model-0). It may not exist or you may not have access to it.";

export function fillerMessage(
  model: string = fillerModel,
  text: string = fillerSentence,
): unknown {
  return {
    id: "be636f96-259f-4c20-baab-435e7ea1f24c",
    container: null,
    model,
    role: "assistant",
    stop_reason: "stop_sequence",
    stop_sequence: "",
    type: "message",
    usage: { input_tokens: 0, output_tokens: 0 },
    content: [{ type: "text", text }],
    context_management: null,
  };
}
