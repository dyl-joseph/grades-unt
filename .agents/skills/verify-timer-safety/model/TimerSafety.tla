---------------------------- MODULE TimerSafety ----------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS Scenario, Variant
VARIABLE s

Attempts == 1..2
ClipboardOutcomes == {"primary", "fallback-copied", "fallback-failed"}
Feedback(outcome) == IF outcome = "fallback-failed" THEN "failed" ELSE "copied"

ShareInit ==
  s = [started |-> 0, pending |-> {}, resets |-> {},
       outcomes |-> [i \in Attempts |-> "none"],
       shown |-> "idle", owner |-> 0, clearedBy |-> 0]

StartCopy ==
  /\ Scenario = "share"
  /\ s.started < 2
  /\ s' = [s EXCEPT !.started = @ + 1, !.pending = @ \cup {s.started + 1}]

CompleteCopy(i, outcome) ==
  /\ Scenario = "share"
  /\ i \in s.pending
  /\ LET next == [s EXCEPT !.pending = @ \ {i}, !.outcomes[i] = outcome]
     IN s' = CASE Variant = "legacy" ->
                    [next EXCEPT !.shown = "copied", !.owner = i,
                                 !.resets = @ \cup {i}, !.clearedBy = 0]
               [] i = s.started ->
                    [next EXCEPT !.shown = Feedback(outcome), !.owner = i]
               [] OTHER -> next

ResetCopy(i) ==
  /\ Scenario = "share"
  /\ i \in s.resets
  /\ s' = [s EXCEPT !.resets = @ \ {i}, !.shown = "idle", !.clearedBy = i]

NoFalseCopySuccess ==
  s.shown = "copied" => s.outcomes[s.owner] \in {"primary", "fallback-copied"}

LatestCopyResult ==
  IF s.started = 0 THEN TRUE
  ELSE s.outcomes[s.started] # "none" => s.owner = s.started

NoOldCopyReset ==
  s.clearedBy = 0 \/ s.clearedBy >= s.owner

ThemeInit ==
  \E theme \in {"light", "dark"} :
    s = [system |-> theme, browserSnapshot |-> FALSE, shown |-> "none"]

ReadBrowserTheme ==
  /\ Scenario = "hydrate"
  /\ ~s.browserSnapshot
  /\ s' = [s EXCEPT !.browserSnapshot = TRUE,
                    !.shown = IF Variant = "legacy" THEN "none" ELSE s.system]

ShowThemeFromTimer ==
  /\ Scenario = "hydrate"
  /\ Variant = "legacy"
  /\ s.browserSnapshot
  /\ s.shown = "none"
  /\ s' = [s EXCEPT !.shown = s.system]

ThemeMatchesSnapshot ==
  s.shown = (IF s.browserSnapshot THEN s.system ELSE "none")

UploadInit ==
  \E expired \in (IF Variant = "legacy" THEN {FALSE} ELSE BOOLEAN) :
    s = [started |-> FALSE, hasPrefix |-> FALSE, expired |-> expired, cancelled |-> FALSE, status |-> 0]

OpenReader ==
  /\ Scenario = "upload"
  /\ ~s.started
  /\ s' = IF s.expired /\ Variant # "no-entry-check"
          THEN [s EXCEPT !.started = TRUE, !.cancelled = TRUE, !.status = 408]
          ELSE [s EXCEPT !.started = TRUE]

ExpiredReadIsCancelled ==
  s.started /\ s.expired => s.cancelled

ReadValidPrefix ==
  /\ Scenario = "upload"
  /\ s.started
  /\ s.status = 0 /\ ~s.expired /\ ~s.hasPrefix
  /\ s' = [s EXCEPT !.hasPrefix = TRUE]

FinishUpload ==
  /\ Scenario = "upload"
  /\ s.started
  /\ s.status = 0 /\ ~s.expired
  /\ s' = [s EXCEPT !.status = IF s.hasPrefix THEN 200 ELSE 400, !.cancelled = TRUE]

ExpireUpload ==
  /\ Scenario = "upload"
  /\ s.started
  /\ s.status = 0 /\ ~s.expired
  /\ s' = [s EXCEPT !.expired = TRUE, !.cancelled = (Variant # "legacy")]

SettleExpiredUpload ==
  /\ Scenario = "upload"
  /\ s.started /\ (s.cancelled \/ Variant = "legacy")
  /\ s.status = 0 /\ s.expired
  /\ s' = [s EXCEPT !.status = IF Variant = "no-abort-check"
                               THEN IF s.hasPrefix THEN 200 ELSE 400
                               ELSE 408,
                    !.cancelled = TRUE]

ExpiredUploadIs408 ==
  s.expired /\ s.status # 0 => s.status = 408 /\ s.cancelled

DebounceInit ==
  s = [effect |-> 1, pending |-> {1}, publishedBy |-> 0, activeAtPublish |-> 0]

ReplaceDebounce ==
  /\ Scenario = "debounce"
  /\ s.effect = 1
  /\ s' = [s EXCEPT !.effect = 2,
                    !.pending = IF Variant = "no-cleanup" THEN @ \cup {2} ELSE {2}]

RunDebounce(i) ==
  /\ Scenario = "debounce"
  /\ i \in s.pending
  /\ s' = [s EXCEPT !.pending = @ \ {i}, !.publishedBy = i, !.activeAtPublish = s.effect]

NoObsoleteDebounce ==
  s.publishedBy = s.activeAtPublish

FallbackInit ==
  s = [switches |-> 0, cleanup |-> {}, removedBy |-> 0, activeAtRemoval |-> 0]

StartFallback ==
  /\ Scenario = "fallback"
  /\ s.switches < 2
  /\ s' = [s EXCEPT !.switches = @ + 1,
                    !.cleanup = IF Variant = "no-cleanup"
                                THEN @ \cup {s.switches + 1} ELSE {s.switches + 1}]

RemoveFallbackClass(i) ==
  /\ Scenario = "fallback"
  /\ i \in s.cleanup
  /\ s' = [s EXCEPT !.cleanup = @ \ {i}, !.removedBy = i, !.activeAtRemoval = s.switches]

NoObsoleteFallbackCleanup ==
  s.removedBy = s.activeAtRemoval

CrossfadeInit ==
  \E theme \in {"light", "dark"} :
    s = [requested |-> theme, applied |-> theme, pending |-> {}, requests |-> 0]

RequestTheme(theme) ==
  /\ Scenario = "crossfade"
  /\ s.requests < 2
  /\ s' = [s EXCEPT !.requested = theme, !.requests = @ + 1,
                    !.pending = IF s.applied = theme THEN @
                                ELSE @ \cup {[id |-> s.requests + 1, theme |-> theme]}]

RequestDark == RequestTheme("dark")
RequestLight == RequestTheme("light")

ApplyViewTransition ==
  /\ Scenario = "crossfade"
  /\ \E update \in s.pending :
       s' = [s EXCEPT !.pending = @ \ {update},
                      !.applied = IF Variant = "legacy" \/ update.id = s.requests
                                  THEN update.theme ELSE @]

SettledThemeMatchesRequest ==
  s.pending = {} => s.applied = s.requested

Init ==
  CASE Scenario = "share" -> ShareInit
    [] Scenario = "hydrate" -> ThemeInit
    [] Scenario = "upload" -> UploadInit
    [] Scenario = "debounce" -> DebounceInit
    [] Scenario = "fallback" -> FallbackInit
    [] Scenario = "crossfade" -> CrossfadeInit

Next ==
  \/ StartCopy
  \/ \E i \in Attempts, outcome \in ClipboardOutcomes : CompleteCopy(i, outcome)
  \/ \E i \in Attempts : ResetCopy(i)
  \/ ReadBrowserTheme
  \/ ShowThemeFromTimer
  \/ OpenReader
  \/ ReadValidPrefix
  \/ FinishUpload
  \/ ExpireUpload
  \/ SettleExpiredUpload
  \/ ReplaceDebounce
  \/ \E i \in Attempts : RunDebounce(i)
  \/ StartFallback
  \/ \E i \in Attempts : RemoveFallbackClass(i)
  \/ RequestDark
  \/ RequestLight
  \/ ApplyViewTransition

=============================================================================
