import assert from 'node:assert/strict';

/** Observe the real post-activation Edu UI. No licensing operation is mocked or bypassed here. */
export async function inspectEduDesktopSession(page){
 await page.getByRole('button',{name:'Resistor Edu 학습 홈',exact:true}).waitFor({timeout:30000});
 const state=await page.evaluate(()=>window.mos.rpc('license.status',{}));
 assert.equal(state.ok,true);assert.equal(state.result.authorized,true);assert.equal(state.result.edition,'edu');
 assert.equal(await page.title(),'Resistor Edu');

 // Edu exposes management through settings, not the Industry floating button.
 await page.getByRole('button',{name:'설정',exact:true}).click();
 const settings=page.getByRole('dialog',{name:'앱 설정',exact:true});
 await settings.getByRole('button',{name:/^시리얼·기기/}).click();
 const management=page.getByRole('dialog',{name:'Resistor Edu 기기 사용권',exact:true});
 await management.waitFor({state:'visible',timeout:10000});
 await management.getByRole('button',{name:'작업으로 돌아가기',exact:true}).click();
 await settings.waitFor({state:'visible',timeout:10000});
 await settings.getByRole('button',{name:'앱 설정 닫기',exact:true}).click();
 await settings.waitFor({state:'hidden',timeout:10000});
 return {activation_checked:true,edition_title:'Resistor Edu',window_loaded:true,management_ui_checked:true};
}

// Runs only inside the isolated, disposable QA profile opened by edu-native-desktop-qa.
// Exercise both cancellation and confirmation through the same UI as a new adult learner.
export async function observeEduOnlineAccess(page){
 const readAccess=async()=>{
  const status=await page.evaluate(()=>window.mos.rpc('online.access.status',{}));
  assert.equal(status.ok,true);assert.equal(status.result.edition,'edu');assert.equal(status.result.required,true);
  return status.result.acknowledged;
 };
 const prompt=page.getByRole('dialog',{name:'온라인 연결 전에 한 번만 확인해 주세요',exact:true});
 const confirm=prompt.getByRole('button',{name:'확인하고 계속',exact:true});
 const submit=page.getByRole('button',{name:'이 기기 인증',exact:true});
 assert.equal(await readAccess(),false);
 await submit.click();
 await prompt.waitFor({state:'visible',timeout:10000});
 assert.equal(await confirm.isDisabled(),true);
 await prompt.getByRole('button',{name:'취소',exact:true}).click();
 await prompt.waitFor({state:'hidden'});
 assert.equal(await readAccess(),false);
 const license=await page.evaluate(()=>window.mos.rpc('license.status',{}));
 assert.equal(license.ok,true);assert.equal(license.result.authorized,false);
 await submit.click();
 await prompt.waitFor({state:'visible',timeout:10000});
 await prompt.getByRole('checkbox',{name:'저는 만 14세 이상입니다.',exact:true}).check();
 await confirm.click();
 await prompt.waitFor({state:'hidden',timeout:10000});
 assert.equal(await readAccess(),true);
 return {online_access_checked:true};
}
