/** `approval` namespace dictionaries. */

/** Simplified Chinese dictionary and key-set source of truth. */
export const zh = {
  'decision.sending': "正在提交选择…",
  'decision.submitted': "选择已提交，等待请求结束",
  'decision.detail': "操作详情",
  'decision.retry': "未能确认提交结果。若请求仍有效，可重试。",
  'decision.unavailable': "此请求已无法处理，请返回会话查看最新状态。",
  'decision.scope': "请求工具：{toolName}。允许一次仅处理当前请求，不代表业务发布或验收。",
  waiting: '等待审批',
  'detail.aria': '审批详情',
  escalation: '工具 {toolName} 请求越权执行',
  reject: '拒绝',
  allow: '允许',
  allowOnce: '允许一次',
  rememberChoice: '记住我的选择',
  rememberChoiceForApp: '记住对此应用的选择',
} satisfies Record<string, string>

/** Approval dictionary key union. */
export type ApprovalKey = keyof typeof zh

/** English dictionary, checked against the Chinese key set. */
export const en = {
  'decision.sending': "Submitting decision…",
  'decision.submitted': "Decision submitted; waiting for request to close",
  'decision.detail': "Operation details",
  'decision.retry': "Submission could not be confirmed. Retry only if the request is still available.",
  'decision.unavailable': "This request is no longer answerable. Return to the conversation for its latest state.",
  'decision.scope': "Requesting tool: {toolName}. Allow once applies to this request, not business publication or acceptance.",
  waiting: 'Waiting for approval',
  'detail.aria': 'Approval details',
  escalation: 'Tool {toolName} requests privileged execution',
  reject: 'Reject',
  allow: 'Allow',
  allowOnce: 'Allow once',
  rememberChoice: 'Remember my choice',
  rememberChoiceForApp: 'Remember my choice for this app',
} satisfies Record<ApprovalKey, string>

/** Japanese copy, checked against the English keys. */
export const ja = {
  'decision.sending': "選択を送信中…",
  'decision.submitted': "選択を送信しました。リクエストの終了を待っています",
  'decision.detail': "操作の詳細",
  'decision.retry': "送信を確認できませんでした。リクエストが有効な場合のみ再試行してください。",
  'decision.unavailable': "このリクエストには回答できません。会話で最新の状態を確認してください。",
  'decision.scope': "要求元ツール：{toolName}。1 回の許可は現在の要求のみを対象とし、業務上の公開や承認を意味しません。",
  'waiting': '承認待ち',
  'detail.aria': '承認の詳細',
  'escalation': 'ツール {toolName} が特権実行を要求しています',
  'reject': '拒否',
  'allow': '許可',
  'allowOnce': '1 回だけ許可',
  'rememberChoice': '選択を記憶する',
  'rememberChoiceForApp': 'このアプリの選択を記憶する',
} satisfies Record<keyof typeof en, string>

/** Spanish dictionary, checked against the English keys. */
export const es = {
  'decision.sending': "Enviando decisión…",
  'decision.submitted': "Decisión enviada; esperando el cierre de la solicitud",
  'decision.detail': "Detalles de la operación",
  'decision.retry': "No se pudo confirmar el envío. Reintente solo si la solicitud sigue disponible.",
  'decision.unavailable': "Esta solicitud ya no admite respuesta. Consulte la conversación.",
  'decision.scope': "Herramienta solicitante: {toolName}. El permiso se aplica solo a esta solicitud, no a la publicación ni a la aceptación del negocio.",
  waiting: 'Esperando aprobación',
  'detail.aria': 'Detalles de aprobación',
  escalation: 'La herramienta {toolName} solicita ejecución privilegiada',
  reject: 'Rechazar',
  allow: 'Permitir',
  allowOnce: 'permitir una vez',
  rememberChoice: 'Recordar mi elección',
  rememberChoiceForApp: 'Recordar mi elección para esta aplicación',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  'decision.sending': "Envoi de la décision…",
  'decision.submitted': "Décision envoyée ; en attente de la clôture de la demande",
  'decision.detail': "Détails de l’opération",
  'decision.retry': "Envoi non confirmé. Réessayez uniquement si la demande est toujours disponible.",
  'decision.unavailable': "Cette demande ne peut plus recevoir de réponse. Consultez la conversation.",
  'decision.scope': "Outil demandeur : {toolName}. Une autorisation unique concerne cette demande, pas la publication ni la validation métier.",
  waiting: "En attente d'approbation",
  'detail.aria': "Détails de l'approbation",
  escalation: "L'outil {toolName} demande une exécution privilégiée",
  reject: 'Rejeter',
  allow: 'Autoriser',
  allowOnce: 'Autoriser une fois',
  rememberChoice: 'Mémoriser mon choix',
  rememberChoiceForApp: 'Mémoriser mon choix pour cette application',
} satisfies Record<keyof typeof en, string>

/** German dictionary, checked against the English keys. */
export const de = {
  'decision.sending': "Entscheidung wird gesendet…",
  'decision.submitted': "Entscheidung gesendet; Abschluss der Anfrage steht aus",
  'decision.detail': "Details des Vorgangs",
  'decision.retry': "Übermittlung nicht bestätigt. Nur bei weiterhin verfügbarer Anfrage erneut versuchen.",
  'decision.unavailable': "Diese Anfrage kann nicht mehr beantwortet werden. Prüfen Sie die Unterhaltung.",
  'decision.scope': "Anfragendes Tool: {toolName}. Einmalige Erlaubnis gilt nur für diese Anfrage, nicht für fachliche Freigabe oder Abnahme.",
  waiting: 'Warten auf Genehmigung',
  'detail.aria': 'Einzelheiten zur Genehmigung',
  escalation: 'Tool {toolName} fordert privilegierte Ausführung an',
  reject: 'Ablehnen',
  allow: 'Erlauben',
  allowOnce: 'Einmal zulassen',
  rememberChoice: 'Meine Auswahl merken',
  rememberChoiceForApp: 'Meine Auswahl für diese App merken',
} satisfies Record<keyof typeof en, string>

/** Russian dictionary, checked against the English keys. */
export const ru = {
  'decision.sending': "Отправка решения…",
  'decision.submitted': "Решение отправлено; ожидается завершение запроса",
  'decision.detail': "Детали операции",
  'decision.retry': "Не удалось подтвердить отправку. Повторите только при доступном запросе.",
  'decision.unavailable': "На этот запрос больше нельзя ответить. Проверьте состояние в беседе.",
  'decision.scope': "Инструмент: {toolName}. Разовое разрешение относится только к этому запросу, а не к публикации или бизнес-приёмке.",
  waiting: 'Ожидание одобрения',
  'detail.aria': 'Детали утверждения',
  escalation: 'Инструмент {toolName} запрашивает привилегированное выполнение',
  reject: 'Отклонить',
  allow: 'Разрешить',
  allowOnce: 'Разрешить один раз',
  rememberChoice: 'Запомнить мой выбор',
  rememberChoiceForApp: 'Запомнить мой выбор для этого приложения',
} satisfies Record<keyof typeof en, string>

/** Portuguese dictionary, checked against the English keys. */
export const pt = {
  'decision.sending': "Enviando decisão…",
  'decision.submitted': "Decisão enviada; aguardando o encerramento da solicitação",
  'decision.detail': "Detalhes da operação",
  'decision.retry': "Não foi possível confirmar o envio. Tente novamente somente se a solicitação estiver disponível.",
  'decision.unavailable': "Esta solicitação não aceita mais respostas. Consulte a conversa.",
  'decision.scope': "Ferramenta solicitante: {toolName}. A permissão única vale apenas para esta solicitação, não para publicação ou aceite de negócio.",
  waiting: 'Aguardando aprovação',
  'detail.aria': 'Detalhes de aprovação',
  escalation: 'A ferramenta {toolName} solicita execução privilegiada',
  reject: 'Rejeitar',
  allow: 'Permitir',
  allowOnce: 'Permitir uma vez',
  rememberChoice: 'Lembrar minha escolha',
  rememberChoiceForApp: 'Lembrar minha escolha para este aplicativo',
} satisfies Record<keyof typeof en, string>
