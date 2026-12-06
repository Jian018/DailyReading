# Pronunciation Training

Apply `supabase/migrations/20261205_pronunciation.sql` if it is not already installed, then run `supabase/migrations/20261206_reading_library.sql` in the same Supabase project that runs Journal. The second migration creates private per-user custom articles and learning history. The existing `OPENAI_API_KEY`, Supabase project URL, publishable/secret keys and Journal session cookies are used. The OpenAI project needs access to `gpt-live-transcribe`, `gpt-transcribe`, `gpt-audio-1.5` and `gpt-4o-mini-tts`. Use HTTPS on devices or `http://localhost` for local testing.

The microphone stream feeds one MediaRecorder, an AnalyserNode and the WebRTC audio track. Speech followed by silence commits a turn without stopping capture. The Finish & Review button stops capture, flushes the final MediaRecorder data and waits for pending realtime turns. The app waits up to 12.5 seconds for outstanding results before falling back to the recording. Mute silences capture and transmission; Pause also pauses MediaRecorder and its timer. Test Microphone is a five-second local-only recording.

The server exchanges SDP using a short-lived transcription credential. ASR receives audio only. The app decodes the original recording into time ranges from detected speech, and tries file transcription for incomplete turns. It labels recovered text as **录音补转**. Text alignment selects likely reference sentences for independent audio assessment. Neighboring speech can share the original clip when ASR doesn't give a reliable time boundary. Ambiguous matches are left unassessed. Orange denotes possible reading differences; green and red require audio-model evidence for the specific word occurrence. Workshop evaluates fresh audio and advances after a passing sentence or an explicit skip. The rolling 24-hour limits are 20 Realtime connections, 100 file-transcription and assessment calls combined, and 40 uncached demos per user, plus 18 paid attempts per minute.

At the bottom of either reader, **Next Article → Confirm & Continue** saves reading duration, vocabulary, pronunciation feedback and completion time. Pronunciation Completed requires an audio-backed pass for every sentence. Guest reading history is browser-local. Signed-in users have private history and draft metadata in Supabase. Complete recordings are saved to IndexedDB on the current browser/origin only after confirming completion, and can be replayed or deleted in history. OpenAI processes submitted audio under the API project's data controls.

**Custom Article → New Draft** uses the existing Journal account. Input is autosaved to the current browser and synced to Supabase. Start Reading opens the same reader and pronunciation panel used by Daily Reading. Drafts and completed articles are accessible from My Articles. An empty title is displayed as Untitled Article.

## Live acceptance checks

Use a test Journal account and consenting human speakers. For error cases, record a normal take and a deliberate contrasting take. Keep the ASR result and pronunciation result for comparison. Judge whether the marked occurrence and explanation match what is audible. Treat any unreliable or ambiguous result as uncertain and never report a numerical score.

| Real recordings or action | Expected behavior |
| --- | --- |
| Same spelling and ASR in both takes, with shifted stress in **specifically**, **assistant**, **judgment** or **complaint** | The audio check can distinguish a clear stress change even with identical ASR. A noisy or ambiguous take remains uncertain. |
| **ship / sheep**, **think / sink** | Clear vowel or consonant changes get audio-backed feedback. ASR substitutions are shown separately. |
| **I packed it**, with a clearly missing consonant in one take | Check the ending without penalizing a valid General American unreleased stop. |
| **Rory reads rare words**, with an audible R contrast | Check clear R differences and accept natural rhotic variants. |
| **Think, think again**, varying only the second occurrence | Only label an occurrence when it can be located reliably. |
| Background noise, silence and an interrupted recording | No passing verdict on unusable audio. A partial original remains playable and removable when capture delivered data. |
| Block permissions, then allow them and retry | Helpful error on denial, successful retry after permission is granted. |
| On Chrome, Edge and physical iOS Safari, speak, pause for ten seconds, continue, read for three minutes, finish and replay | Audio Diagnostics shows RMS changes, an active recorder, growing RTP packets and bytes, and real OpenAI transcript events. Silence never ends recording. Finish yields a playable original and finalized text. |
| Open Next Article, cancel, then confirm; reload while editing a draft and read it aloud | Cancel stays on the current article. Confirm saves one completion. Reload restores input. Custom text uses the same voice and reading UI. |
| Train a problem word, then retry the full sentence and also exercise Skip | Every attempt uses fresh audio. An uncertain or failed result stays on the task. Skip is logged separately. |

API references: [Realtime transcription](https://developers.openai.com/api/docs/guides/realtime-transcription), [WebRTC](https://developers.openai.com/api/docs/guides/voice-webrtc?voice-api=realtime), [audio input](https://developers.openai.com/api/docs/guides/audio-chat-completions), [speech generation](https://developers.openai.com/api/docs/guides/text-to-speech).
