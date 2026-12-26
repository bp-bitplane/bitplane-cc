#!/bin/sh
# Stands in for Claude Code in the Docker gateway, so that an Adjutant tab works there without an
# account: it speaks the control protocol, and the first word of a message says what it does.
#
#   edit      asks to edit a file
#   ask       asks a question with several answers
#   wait      works until it is stopped
#   slow      takes three seconds
#   long <n>  runs n tools at once, for a long conversation
#
# Anything else is answered at once. A `claude` installed in the container's home comes before it.
if [ "$1" = --version ]; then
  echo "2.1.358 (Claude Code)"
  exit 0
fi

emit() { printf '%s\n' "$1"; }
state() { emit "{\"type\":\"system\",\"subtype\":\"session_state_changed\",\"state\":\"$1\"}"; }
say() { emit "{\"type\":\"assistant\",\"message\":{\"model\":\"fake\",\"content\":[{\"type\":\"text\",\"text\":\"$1\"}]}}"; }
delta() { emit "{\"type\":\"stream_event\",\"event\":{\"delta\":{\"type\":\"text_delta\",\"text\":\"$1\"}},\"parent_tool_use_id\":null}"; }
# call <id> <tool> <input>
call() { emit "{\"type\":\"assistant\",\"message\":{\"model\":\"fake\",\"content\":[{\"type\":\"tool_use\",\"id\":\"$1\",\"name\":\"$2\",\"input\":$3}]}}"; }
# returned <id> <text> <accept|reject>
returned() {
  failed=false
  [ "$3" = reject ] && failed=true
  emit "{\"type\":\"user\",\"message\":{\"role\":\"user\",\"content\":[{\"type\":\"tool_result\",\"tool_use_id\":\"$1\",\"content\":\"$2\",\"is_error\":$failed}]},\"tool_result_meta\":[{\"id\":\"$1\",\"permission_decision\":{\"decision\":\"$3\"}}]}"
}
# Asks to go on with a call and waits for the answer, which is then in $line. Fails when stopped.
permit() {
  asks=$((asks + 1))
  emit "{\"type\":\"control_request\",\"request_id\":\"ask-$$-$asks\",\"request\":{\"subtype\":\"can_use_tool\",\"tool_name\":\"$2\",\"input\":$3,\"tool_use_id\":\"$1\"}}"
  while next; do
    case "$line" in
      *"\"ask-$$-$asks\""*) return 0 ;;
      *'"subtype":"interrupt"'*) return 1 ;;
    esac
  done
}
done_turn() { emit '{"type":"result","subtype":"success","duration_ms":1000,"total_cost_usd":0}'; }
stopped() { emit '{"type":"result","subtype":"error_during_execution","is_error":true,"terminal_reason":"aborted_streaming","duration_ms":1000,"total_cost_usd":0}'; }

# Reads one line into $line, and answers it if it is a request.
next() {
  IFS= read -r line || exit 0
  case "$line" in *'"type":"control_request"'*) ;; *) return 0 ;; esac
  id=$(printf '%s' "$line" | sed -n 's/.*"request_id":"\([^"]*\)".*/\1/p')
  answer='{}'
  case "$line" in
    *'"subtype":"initialize"'*)
      answer='{"claude_code_version":"2.1.358","current_permission_mode":"default","models":[{"value":"default","displayName":"Default"},{"value":"fast","displayName":"Fast","supportedEffortLevels":["low","high"]}],"commands":[{"name":"compact","description":"Make room in the context"}]}' ;;
    *'"subtype":"get_context_usage"'*) answer='{"totalTokens":1200,"maxTokens":200000}' ;;
  esac
  emit "{\"type\":\"control_response\",\"response\":{\"subtype\":\"success\",\"request_id\":\"$id\",\"response\":$answer}}"
}

turn() {
  case "$1" in
    edit*)
      input='{"file_path":"README.md","old_string":"# sample","new_string":"# example"}'
      tool="edit-$$-$turns"
      call "$tool" Edit "$input"
      permit "$tool" Edit "$input" || { stopped; return; }
      case "$line" in
        *'"behavior":"allow"'*) returned "$tool" "Edited" accept; say "The edit is made." ;;
        *) returned "$tool" "The user refused" reject; say "Then I leave it." ;;
      esac ;;
    ask*)
      input='{"questions":[{"question":"Which fruit?","header":"Fruit","multiSelect":true,"options":[{"label":"Apple"},{"label":"Pear"},{"label":"Plum"}]}]}'
      tool="ask-$$-$turns"
      call "$tool" AskUserQuestion "$input"
      permit "$tool" AskUserQuestion "$input" || { stopped; return; }
      returned "$tool" "Answered" accept
      say "You picked $(printf '%s' "$line" | sed -n 's/.*"answers":{\([^}]*\)}.*/\1/p' | sed 's/.*?"://' | tr -d '"[]')" ;;
    wait*)
      delta "Working on it"
      while next; do case "$line" in *'"subtype":"interrupt"'*) break ;; esac; done
      stopped
      return ;;
    slow*) sleep 3; say "That took a while." ;;
    long*)
      n=0
      count=$(printf '%s' "$1" | tr -cd '0-9')
      output=$(printf '%01000d' 0)
      while [ "$n" -lt "${count:-100}" ]; do
        n=$((n + 1))
        call "long-$$-$turns-$n" Bash "{\"command\":\"step $n\"}"
        returned "long-$$-$turns-$n" "$output" accept
        [ $((n % 10)) = 0 ] && say "Step **$n** is done. $output"
      done
      say "All $n steps are done." ;;
    *) delta "Hel"; say "Hello from the fake Claude." ;;
  esac
  done_turn
}

turns=0
asks=0
while next; do
  case "$line" in *'"type":"user"'*) ;; *) continue ;; esac
  turns=$((turns + 1))
  uuid=$(printf '%s' "$line" | sed -n 's/.*"uuid":"\([^"]*\)".*/\1/p')
  text=$(printf '%s' "$line" | sed -n 's/.*"\(content\|text\)":"\([^"]*\)".*/\2/p')
  state running
  emit "{\"type\":\"command_lifecycle\",\"command_uuid\":\"$uuid\",\"state\":\"started\"}"
  turn "$text"
  state idle
done
