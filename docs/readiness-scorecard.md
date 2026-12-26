# Readiness scorecard

Scores are engineering judgments on the local prototype, not certification.
Each row defines the evidence needed for a 10 before assigning a score.

| Area | A 10 requires | Current | Evidence and gap |
| --- | --- | --- | --- |
| Functionality | All specified flows pass end to end | 8 | Menu, payment, pickup, cash and lab flows exercised. Real payments remain out of scope. |
| Security | Independent review and verified controls under realistic abuse | 7 | JWT, OTP, signature and ownership tests pass. Local secrets and process-local limits remain. |
| Reliability | Recovery demonstrated under sustained failures | 7 | PostgreSQL race and reconciliation tests pass. Mock state is ephemeral and load testing is absent. |
| Architecture | Clear boundaries and measured operational behavior | 8 | Separate frontend, backend, database and mock gateway. Production operations are unproven. |
| UX | Real vendor usability and accessibility validation | 7 | Hindi/English and two viewport checks pass. Sunlight and assistive technology field tests remain. |
| ML honesty | Claims and evaluation fully match the implemented scorer | 9 | Live rules and offline experiments are distinguished. Independent model validation is absent. |
| Tests | Reproducible full CI and failure-path evidence | 8 | Local Java, Python and Playwright checks pass. Remote CI and full clean-clone gate require confirmation. |
| Documentation | Current architecture, limitations and paper comparison verified | 8 | README, threat model, gallery and demo script are present. Accepted paper was unavailable. |
| Portfolio | Demonstration and independent technical review complete | 8 | Demo and screenshots are available. Independent reviewer and field evidence remain. |
| Deployment | Secure, repeatable operation with monitoring and recovery | 4 | Local Compose works. No real gateway, OTP delivery, operational controls or production certification. |

No category receives 10 without the evidence listed. See
[verification](recovery-verification.md) for the test scope and remaining risks.
