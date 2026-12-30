#!/usr/bin/env python3
"""Fake OpenCode ACP server for the Agent Build/subagent/question browser smoke."""
import json
import os
import sys
import time

LOG = os.environ.get("FAKE_ACP_LOG", "")


def log(dir_name, message):
    if not LOG:
        return
    try:
        with open(LOG, "a", encoding="utf-8") as handle:
            handle.write(json.dumps({"dir": dir_name, "msg": message}) + "\n")
    except Exception:
        pass


def send(obj):
    log("out", obj)
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


def recv(msg):
    log("in", msg)


def config_options(cwd, model="opencode-go/fake-model", mode="plan"):
    return [
        {
            "id": "model",
            "name": "Model",
            "category": "model",
            "type": "select",
            "currentValue": model,
            "options": [
                {"value": "opencode-go/fake-model", "name": "OpenCode Go / Fake Model"},
                {"value": "opencode-go/fake-model-b", "name": "OpenCode Go / Fake Model B"},
            ],
        },
        {
            "id": "effort",
            "name": "Effort",
            "category": "thought_level",
            "type": "select",
            "currentValue": "default",
            "options": [
                {"value": "default", "name": "Default"},
                {"value": "low", "name": "Low"},
                {"value": "high", "name": "High"},
            ],
        },
        {
            "id": "mode",
            "name": "Mode",
            "type": "select",
            "currentValue": mode,
            "options": [{"value": "plan", "name": "Plan"}, {"value": "build", "name": "Build"}],
        },
    ]


ARGS = sys.argv[1:]
if "--version" in ARGS:
    sys.stdout.write("opencode 0.0-fake\n")
    sys.exit(0)
if "--help" in ARGS:
    sys.stdout.write("Fake OpenCode ACP server\n")
    sys.exit(0)

state = {
    "cwd": os.getcwd(),
    "session_id": "ses_root_1",
    "mode": "plan",
    "model": "opencode-go/fake-model",
    "pending_question": None,
    "pending_permission": None,
    "prompt_count": 0,
}


def update(session_id, payload):
    send({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": session_id, "update": payload}})


def permission(request_id, session_id, tool_call, extra_meta=None, options=None):
    tool = dict(tool_call)
    if extra_meta:
        tool["_meta"] = extra_meta
    send({
        "jsonrpc": "2.0",
        "id": request_id,
        "method": "session/request_permission",
        "params": {
            "sessionId": session_id,
            "toolCall": tool,
            "options": options or [
                {"optionId": "once", "kind": "allow_once", "name": "Allow once"},
                {"optionId": "reject", "kind": "reject_once", "name": "Reject"},
            ],
        },
    })


for raw in sys.stdin:
    raw = raw.strip()
    if not raw:
        continue
    try:
        message = json.loads(raw)
    except Exception:
        continue
    recv(message)
    method = message.get("method")
    mid = message.get("id")
    params = message.get("params") or {}

    # Client responses to our agent->client requests.
    if method is None:
        pending_perm = state.get("pending_permission")
        if pending_perm and pending_perm.get("request_id") == mid:
            result = message.get("result") or {}
            outcome = result.get("outcome") or {}
            option_id = outcome.get("optionId")
            state["pending_permission"] = None
            if outcome.get("outcome") == "cancelled":
                send({"jsonrpc": "2.0", "id": pending_perm["prompt_id"], "result": {"stopReason": "cancelled"}})
            else:
                update(pending_perm["session_id"], {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Permission answer: " + str(option_id)}})
                send({"jsonrpc": "2.0", "id": pending_perm["prompt_id"], "result": {"stopReason": "end_turn"}})
            continue
        if mid in (7001, 7002, 7003):
            pending = state.get("pending_question")
            result = message.get("result") or {}
            action = result.get("action")
            if pending and pending.get("question_id") == mid:
                state["pending_question"] = None
                if action == "accept":
                    content = result.get("content") or {}
                    update(pending["session_id"], {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Answer: " + json.dumps(content, sort_keys=True)}})
                    send({"jsonrpc": "2.0", "id": pending["prompt_id"], "result": {"stopReason": "end_turn"}})
                elif action == "decline":
                    update(pending["session_id"], {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Question declined."}})
                    send({"jsonrpc": "2.0", "id": pending["prompt_id"], "result": {"stopReason": "end_turn"}})
                else:
                    send({"jsonrpc": "2.0", "id": pending["prompt_id"], "result": {"stopReason": "cancelled"}})
        continue

    if method == "initialize":
        send({"jsonrpc": "2.0", "id": mid, "result": {"protocolVersion": 1, "agentCapabilities": {"loadSession": True}, "agentInfo": {"name": "FakeOpenCode", "version": "0.0"}}})
    elif method == "session/new":
        state["cwd"] = params.get("cwd") or state["cwd"]
        state["session_id"] = "ses_root_1"
        state["mode"] = "plan"
        state["pending_question"] = None
        state["pending_permission"] = None
        state["prompt_count"] = 0
        send({"jsonrpc": "2.0", "id": mid, "result": {"sessionId": state["session_id"], "configOptions": config_options(state["cwd"], state["model"], state["mode"])}})
    elif method == "session/load":
        sid = params.get("sessionId") or "ses_root_1"
        state["session_id"] = sid
        state["mode"] = "plan"
        state["pending_question"] = None
        state["pending_permission"] = None
        send({"jsonrpc": "2.0", "id": mid, "result": {"sessionId": sid, "configOptions": config_options(state["cwd"], state["model"], state["mode"])}})
    elif method == "session/set_mode":
        state["mode"] = params.get("modeId") or state["mode"]
        send({"jsonrpc": "2.0", "id": mid, "result": {}})
    elif method == "session/set_config_option":
        if params.get("configId") == "model":
            state["model"] = params.get("value") or state["model"]
        send({"jsonrpc": "2.0", "id": mid, "result": {"configOptions": config_options(state["cwd"], state["model"], state["mode"])}})
    elif method == "session/delete":
        send({"jsonrpc": "2.0", "id": mid, "result": {}})
    elif method == "session/cancel":
        send({"jsonrpc": "2.0", "id": mid, "result": {}} if mid is not None else {"jsonrpc": "2.0", "method": "session/cancelled"})
        pending = state.get("pending_question")
        if pending and pending.get("session_id") in (params.get("sessionId"), state["session_id"]):
            update(pending["session_id"], {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Cancelled while waiting for an answer."}})
            send({"jsonrpc": "2.0", "id": pending["prompt_id"], "result": {"stopReason": "cancelled"}})
            state["pending_question"] = None
        pending_perm = state.get("pending_permission")
        if pending_perm and pending_perm.get("session_id") in (params.get("sessionId"), state["session_id"]):
            send({"jsonrpc": "2.0", "id": pending_perm["prompt_id"], "result": {"stopReason": "cancelled"}})
            state["pending_permission"] = None
    elif method == "session/prompt":
        sid = params.get("sessionId") or state["session_id"]
        text = ""
        for block in params.get("prompt") or []:
            if isinstance(block, dict) and isinstance(block.get("text"), str):
                text += block["text"]
        state["prompt_count"] += 1
        if "ASK_QUESTION" in text:
            update(sid, {"sessionUpdate": "tool_call", "toolCallId": "call_question", "title": "Ask the user", "kind": "other", "status": "pending"})
            state["pending_question"] = {"question_id": 7001, "prompt_id": mid, "session_id": sid}
            send({
                "jsonrpc": "2.0",
                "id": 7001,
                "method": "elicitation/create",
                "params": {
                    "sessionId": sid,
                    "toolCallId": "call_question",
                    "mode": "form",
                    "message": "Which package manager should the setup use?",
                    "requestedSchema": {
                        "type": "object",
                        "properties": {
                            "pm": {"type": "string", "title": "Package manager", "description": "Pick the package manager", "oneOf": [{"const": "bun", "title": "Bun"}, {"const": "npm", "title": "npm"}]},
                            "pm_custom": {"type": "string", "title": "Other", "description": "Type your own answer (optional)"},
                        },
                        "required": ["pm"],
                    },
                },
            })
        elif "ASK_MULTI_QUESTION" in text:
            update(sid, {"sessionUpdate": "tool_call", "toolCallId": "call_multi_question", "title": "Ask the user", "kind": "other", "status": "pending"})
            state["pending_question"] = {"question_id": 7003, "prompt_id": mid, "session_id": sid}
            send({
                "jsonrpc": "2.0",
                "id": 7003,
                "method": "elicitation/create",
                "params": {
                    "sessionId": sid,
                    "toolCallId": "call_multi_question",
                    "mode": "form",
                    "message": "Plan the next slice with the agent",
                    "requestedSchema": {
                        "type": "object",
                        "properties": {
                            "slice": {
                                "type": "string",
                                "title": "Target slice",
                                "description": "Choose which slice to build first.",
                                "oneOf": [
                                    {"const": "beats", "title": "Beat editing", "description": "Rename, edit, duplicate and delete beats in place."},
                                    {"const": "palette", "title": "Palette picker", "description": "Palette picker and shelf for style presets."},
                                    {"const": "chat", "title": "Project chat", "description": "Backend conversation for the Project Agent drawer."},
                                    {"const": "audio", "title": "Audio", "description": "Voice, music and SFX for the new studio shell."},
                                ],
                            },
                            "scope": {
                                "type": "array",
                                "title": "Scope shelf",
                                "description": "Select every piece that should enter this slice.",
                                "items": {
                                    "type": "string",
                                    "oneOf": [
                                        {"const": "edit", "title": "Editing in place", "description": "Rename, edit and duplicate without opening a panel."},
                                        {"const": "overwrite", "title": "Story overwrite", "description": "Save over an existing beat after confirmation."},
                                        {"const": "suggest", "title": "Palette suggestion", "description": "Suggestions derived from the frame sheet."},
                                    ],
                                },
                            },
                            "scope_custom": {"type": "string", "title": "Other", "description": "Type your own answer (optional)"},
                            "note": {"type": "string", "title": "Note for the agent", "description": "Anything the agent should keep in mind."},
                        },
                        "required": ["slice", "scope"],
                    },
                },
            })
        elif "ASK_CHILD_QUESTION" in text:
            update(sid, {"sessionUpdate": "subagent_update", "sessionId": "ses_child_q", "title": "Child asking", "description": "Asks before continuing", "state": {"state": "running"}})
            state["pending_question"] = {"question_id": 7002, "prompt_id": mid, "session_id": "ses_child_q"}
            send({
                "jsonrpc": "2.0",
                "id": 7002,
                "method": "elicitation/create",
                "params": {
                    "sessionId": "ses_child_q",
                    "mode": "form",
                    "message": "Enable the optional check?",
                    "requestedSchema": {
                        "type": "object",
                        "properties": {"allow": {"type": "boolean", "title": "Run the check"}},
                        "required": ["allow"],
                    },
                },
            })
        elif "PERMISSION_READ_INSIDE" in text:
            permission(8101, sid, {
                "toolCallId": "call_read_inside", "title": "Read README.md", "kind": "read", "status": "pending",
                "locations": [{"path": os.path.join(state["cwd"], "README.md")}], "rawInput": {"filePath": "README.md"},
            }, options=[
                {"optionId": "once", "kind": "allow_once", "name": "Allow once"},
                {"optionId": "always", "kind": "allow_always", "name": "Always allow"},
                {"optionId": "reject", "kind": "reject_once", "name": "Reject"},
            ])
            state["pending_permission"] = {"request_id": 8101, "prompt_id": mid, "session_id": sid}
        elif "PERMISSION_READ_OUTSIDE" in text:
            outside = os.path.join(os.path.dirname(state["cwd"]), "outside", "notes.md")
            permission(8102, sid, {
                "toolCallId": "call_read_outside", "title": "Read outside notes", "kind": "read", "status": "pending",
                "locations": [{"path": outside}], "rawInput": {"filePath": outside},
            }, options=[
                {"optionId": "once", "kind": "allow_once", "name": "Allow once"},
                {"optionId": "always", "kind": "allow_always", "name": "Always allow"},
                {"optionId": "reject", "kind": "reject_once", "name": "Reject"},
            ])
            state["pending_permission"] = {"request_id": 8102, "prompt_id": mid, "session_id": sid}
        elif "PERMISSION_PLAN_EDIT" in text:
            permission(8103, sid, {
                "toolCallId": "call_edit_plan", "title": "Edit README.md", "kind": "edit", "status": "pending",
                "locations": [{"path": os.path.join(state["cwd"], "README.md")}], "rawInput": {"filePath": "README.md"},
            }, options=[
                {"optionId": "once", "kind": "allow_once", "name": "Allow once"},
                {"optionId": "always", "kind": "allow_always", "name": "Always allow"},
                {"optionId": "reject", "kind": "reject_once", "name": "Reject"},
            ])
            state["pending_permission"] = {"request_id": 8103, "prompt_id": mid, "session_id": sid}
        elif "TRACE_DEMO" in text:
            update(sid, {"sessionUpdate": "agent_thought_chunk", "content": {"type": "text", "text": "Checking how the build behaves. "}, "messageId": "thought_1"})
            update(sid, {"sessionUpdate": "agent_thought_chunk", "content": {"type": "text", "text": "Run the tests next."}, "messageId": "thought_1"})
            update(sid, {"sessionUpdate": "tool_call", "toolCallId": "call_trace_1", "title": "Run tests", "kind": "execute", "status": "pending", "rawInput": {"command": "npm test -- --run"}})
            update(sid, {"sessionUpdate": "tool_call_update", "toolCallId": "call_trace_1", "status": "completed", "rawOutput": "line one\nline two\nline three\n"})
            update(sid, {"sessionUpdate": "tool_call", "toolCallId": "call_trace_2", "title": "Read README", "kind": "read", "status": "pending", "locations": [{"path": os.path.join(state["cwd"], "README.md")}], "rawInput": {"filePath": "README.md"}})
            update(sid, {"sessionUpdate": "tool_call_update", "toolCallId": "call_trace_2", "status": "failed", "rawOutput": "error line\nsecond line"})
            update(sid, {"sessionUpdate": "agent_thought_chunk", "content": {"type": "text", "text": "README is missing the required hint."}, "messageId": "thought_2"})
            update(sid, {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Trace finished with a failed read."}})
            send({"jsonrpc": "2.0", "id": mid, "result": {"stopReason": "end_turn"}})
        elif "TRACE_LIVE" in text:
            update(sid, {"sessionUpdate": "agent_thought_chunk", "content": {"type": "text", "text": "Planning the live check."}, "messageId": "live_thought"})
            update(sid, {"sessionUpdate": "tool_call", "toolCallId": "call_live_1", "title": "Build", "kind": "execute", "status": "pending", "rawInput": {"command": "npm run build"}})
            time.sleep(0.9)
            update(sid, {"sessionUpdate": "tool_call_update", "toolCallId": "call_live_1", "status": "completed", "rawOutput": "built one\nbuilt two\nbuilt three"})
            update(sid, {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Live trace settled."}})
            send({"jsonrpc": "2.0", "id": mid, "result": {"stopReason": "end_turn"}})
        elif "SUBAGENT_TEST" in text:
            cwd = state["cwd"]
            update(sid, {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Starting subagents."}})
            # OpenCode-style child via _meta["opencode/child-session"].
            child_meta = {"opencode/child-session": {"id": "ses_child_1", "parentID": sid, "depth": 1, "title": "Explore child"}}
            update(sid, {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Custom child working."}, "_meta": child_meta})
            update(sid, {"sessionUpdate": "tool_call", "toolCallId": "ses_child_1:call_1", "title": "Explore child: Read file", "kind": "read", "status": "pending", "_meta": child_meta})
            update(sid, {"sessionUpdate": "tool_call_update", "toolCallId": "ses_child_1:call_1", "status": "completed", "_meta": child_meta})
            permission(9001, sid, {"toolCallId": "ses_child_1:call_2", "title": "Run shell in child", "kind": "execute", "status": "pending"}, child_meta)
            permission(9005, sid, {"toolCallId": "ses_child_1:call_3", "title": "Fetch URL", "kind": "fetch", "status": "pending"}, child_meta)

            # Standard ACP v1 subagent child session (Claude/Codex-like).
            update(sid, {"sessionUpdate": "subagent_update", "sessionId": "ses_std_child", "title": "Review child", "description": "Reviews the README", "state": {"state": "running"}, "capabilities": {"cancel": {}}})
            update("ses_std_child", {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Standard child reviewing."}})
            update("ses_std_child", {"sessionUpdate": "session_message", "messageId": "msg_child_in", "senderSessionId": sid, "recipientSessionId": "ses_std_child", "content": [{"type": "text", "text": "Review the README"}]})
            update("ses_std_child", {"sessionUpdate": "agent_thought_chunk", "content": {"type": "text", "text": "Reviewing the README carefully."}, "messageId": "std_thought"})
            update("ses_std_child", {"sessionUpdate": "tool_call", "toolCallId": "call_std_1", "title": "Read README.md", "kind": "read", "status": "pending", "locations": [{"path": os.path.join(cwd, "README.md")}]})
            update("ses_std_child", {"sessionUpdate": "tool_call_update", "toolCallId": "call_std_1", "status": "completed", "rawOutput": "first line\nsecond line\nthird line"})
            permission(9002, "ses_std_child", {"toolCallId": "call_std_2", "title": "Edit README.md", "kind": "edit", "status": "pending", "locations": [{"path": os.path.join(cwd, "README.md")}]})
            permission(9003, "ses_std_child", {"toolCallId": "call_std_3", "title": "Edit outside repo", "kind": "edit", "status": "pending", "locations": [{"path": os.path.join(cwd, "..", "outside.txt")}]})
            permission(9004, "ses_std_child", {"toolCallId": "call_std_4", "title": "Web fetch", "kind": "fetch", "status": "pending"})
            update(sid, {"sessionUpdate": "subagent_update", "sessionId": "ses_std_child", "state": {"state": "idle", "stopReason": "end_turn"}})
            update(sid, {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Subagents done."}})
            send({"jsonrpc": "2.0", "id": mid, "result": {"stopReason": "end_turn"}})
        else:
            update(sid, {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Hello from fake OpenCode (mode " + state["mode"] + ")."}})
            send({"jsonrpc": "2.0", "id": mid, "result": {"stopReason": "end_turn"}})
    else:
        if mid is not None:
            send({"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": "unknown method"}})
