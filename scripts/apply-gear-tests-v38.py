from pathlib import Path
r=Path(__file__).resolve().parents[1]
p=r/'test/reader-browser.cjs';s=p.read_text()
s=s.replace(" await page.locator('#reader-bible-audio summary').first().click();", " await page.locator('[data-bible-action=\"reading-options\"]').click();\n await page.locator('#reader-bible-settings [data-reader-settings-tab=\"voice\"]').click();",1)
s=s.replace(" await page.locator('#reader-bible-audio summary').first().click();", " await page.locator('#reader-bible-settings [data-reader-settings-close]').click();",1)
s=s.replace(" await page.locator('[data-reader-action=\"close\"]').click();", " await page.locator('#reader-book-settings [data-reader-settings-close]').click();\n await page.locator('[data-reader-action=\"close\"]').click();")
s=s.replace(" const snapshot=await page.evaluate", ''' assert.equal(await page.locator('#reader-bible-settings').isVisible(),false,'settings closed initially');
 const bibleGeometry=await page.locator('#bible-text').boundingBox();
 if(width===360)assert.ok(bibleGeometry.height>350,'Bible text gets substantial mobile space: '+bibleGeometry.height);
 const snapshot=await page.evaluate''',1)
s=s.replace(" await page.locator('#reader-bible-settings [data-reader-settings-tab=\"voice\"]').click();", ''' assert.ok(Math.abs((await page.locator('#bible-text').boundingBox()).height-bibleGeometry.height)<2,'settings overlay must not shrink reading viewport');
 assert.equal(await page.locator('[data-bible-action="reading-options"]').getAttribute('aria-expanded'),'true');
 await page.locator('#reader-bible-settings [data-reader-settings-tab="voice"]').click();''',1)
s=s.replace(" await page.locator('[data-reader-action=\"appearance\"]').click();await page.screenshot", ''' assert.equal(await page.locator('#reader-book-settings').isVisible(),false);
 const bookHeight=(await page.locator('#local-reader-body').boundingBox()).height;
 if(width===360)assert.ok(bookHeight>640,'EPUB text gets most of mobile viewport: '+bookHeight);
 await page.locator('[data-reader-action="appearance"]').click();
 assert.ok(Math.abs((await page.locator('#local-reader-body').boundingBox()).height-bookHeight)<2);
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('#reader-book-settings').isVisible(),false);
 assert.equal(await page.locator('#steward-file-reader').isVisible(),true,'Escape closes settings only');
 assert.equal(await page.evaluate(()=>document.activeElement?.dataset.readerAction),'appearance');
 await page.locator('[data-reader-action="appearance"]').click();await page.screenshot''',1)
p.write_text(s)
p=r/'test/adoption-browser.cjs';s=p.read_text();old="await click(p,'[data-bible-action=\"reading-options\"]');";parts=s.split(old);assert len(parts)==7,len(parts);s=parts[0]
for i,t in enumerate(parts[1:]): s+=("await click(p,'#reader-bible-settings [data-reader-settings-close]');" if i in [1,3] else old)+t
p.write_text(s)
p=r/'test/reader-neural-browser.cjs';s=p.read_text();old="await page.locator('#reader-bible-audio .reader-audio-options > summary').click();";parts=s.split(old);assert len(parts)==4,len(parts);s=parts[0]
for i,t in enumerate(parts[1:]): s+=("await page.locator('#reader-bible-settings [data-reader-settings-close]').click();" if i==1 else "await page.locator('[data-bible-action=\"reading-options\"]').click();\n  await page.locator('#reader-bible-settings [data-reader-settings-tab=\"voice\"]').click();")+t
s=s.replace("await playing('bible',true);\n  await page.locator", "await playing('bible',true);\n  await page.locator('#reader-bible-settings [data-reader-settings-close]').click();\n  await page.locator")
old="await page.locator('#reader-book-audio .reader-audio-options > summary').click();"
s=s.replace(old,"await page.locator('[data-reader-action=\"appearance\"]').click();\n  await page.locator('#reader-book-settings [data-reader-settings-tab=\"voice\"]').click();",1)
s=s.replace(old,"await page.locator('#reader-book-settings [data-reader-settings-close]').click();",1);p.write_text(s)
print('Updated modal controls, viewport and real neural Listen-button regressions.')
