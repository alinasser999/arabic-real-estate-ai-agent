/** Install in the COMPANY workbook. Do not hardcode secrets in this source.
 * Script properties: LEADER_AUDIT_URL, LEADER_AUDIT_SECRET, LEADER_TAB_CONFIG.
 * TAB_CONFIG example: {"0":{"codeColumn":1,"headerRow":1}}
 * Install reportEdit as an installable edit trigger, not a simple onEdit.
 * Payload intentionally excludes cell values, owner names and phone numbers.
 * Events are observations, not a guaranteed complete audit stream.
 */
function reportEdit(e) {
  if (!e || !e.range) return;
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('LEADER_AUDIT_URL');
  const secret = props.getProperty('LEADER_AUDIT_SECRET');
  if (!url || !/^https:\/\//.test(url) || !secret) throw new Error('Audit setup missing');
  const config = JSON.parse(props.getProperty('LEADER_TAB_CONFIG') || '{}');
  const sheet = e.range.getSheet();
  const tab = config[String(sheet.getSheetId())];
  if (!tab) return;
  const actorEmail = e.user ? e.user.getEmail() : '';
  const start = Math.max(e.range.getRow(), tab.headerRow + 1);
  const end = e.range.getLastRow();
  if (end - start > 1000) throw new Error('Large edit: reconciliation required');
  for (let row = start; row <= end; row++) {
    const code = String(sheet.getRange(row, tab.codeColumn).getValue());
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(code)) continue;
    const payload = {
      eventId: Utilities.getUuid(), code: code, occurredAt: Date.now(),
      fields: ['columns:' + e.range.getColumn() + '-' + e.range.getLastColumn()],
      singleCell: e.range.getNumRows() === 1 && e.range.getNumColumns() === 1
    };
    if (actorEmail) payload.actorEmail = actorEmail;
    const response = UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(payload),
      headers: {'X-Acme-Audit-Secret': secret}, muteHttpExceptions: true
    });
    if (response.getResponseCode() !== 200) throw new Error('Audit delivery failed: reconciliation required');
  }
}
