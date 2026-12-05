# Pronunciation Training

Apply `supabase/migrations/20261205_pronunciation.sql` to the same Supabase project that runs Journal. The migration adds service-only usage and text-to-speech cache tables. It does not modify existing Journal, article or reading-progress tables. The endpoint uses the existing `OPENAI_API_KEY`, Supabase project URL, publishable and secret keys, and Journal session cookies. The OpenAI project must have access to `gpt-live-transcribe`, `gpt-transcribe`, `gpt-audio-1.5` and `gpt-4o-mini-tts`. Run locally over `http://localhost` or use HTTPS on a device.

Each recording keeps a complete `MediaRecorder` original and separate clips at the learner's sentence boundaries. Click **下一句** after reading a sentence, wait for the next sentence indicator, then continue. Select any sentence to resume from there in another recording. A recording lasts up to three minutes including pauses, and each active sentence is limited to 40 seconds. The server checks the decoded PCM duration and format before requesting analysis. The browser disconnects Realtime when recording finishes. The server limits Realtime connection setup, audio analysis and uncached demos per user and across the project. The rolling 24-hour user limits are 20, 100 and 40 respectively, with a combined 18 attempts per minute. The server exchanges the browser's WebRTC offer using a short-lived Realtime credential and returns only the SDP answer. The in-app session duration is enforced in the browser.

Realtime ASR receives no article text. After recording, if a usable final Realtime transcript is missing, the server tries file transcription from that sentence's recording without using any article text. The page labels recovered text as **录音补转**. The file transcription and independent pronunciation request each use one slot of the shared analysis allowance. The audio model gets the recording clip, the reference and the ASR result. Orange denotes possible reading differences from ASR. Green and red require audio-model evidence associated with the specific occurrence. If evidence, alignment, or transcription is unavailable, retry the sentence. The Workshop checks a new recording on every assessable attempt and advances only after a passing full-sentence attempt or an explicit skip. Only attempt dates, outcomes and occurrence IDs are saved locally in the browser. Learner audio stays in the current page, can be deleted there and is never written to app storage. OpenAI processes the submitted audio under the API project's data controls. Only AI-generated demonstration audio is cached by the server.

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
| Record, pause, resume, mark a new sentence, finish and replay on desktop Chrome and physical iOS Safari / Android Chrome | Two columns on wide screens, stacked on phones, usable controls, independent clip processing and playable original. |
| Train a problem word, then retry the full sentence and also exercise Skip | Every attempt uses fresh audio. An uncertain or failed result stays on the task. Skip is logged separately. |

API references: [Realtime transcription](https://developers.openai.com/api/docs/guides/realtime-transcription), [WebRTC](https://developers.openai.com/api/docs/guides/voice-webrtc?voice-api=realtime), [audio input](https://developers.openai.com/api/docs/guides/audio-chat-completions), [speech generation](https://developers.openai.com/api/docs/guides/text-to-speech).
