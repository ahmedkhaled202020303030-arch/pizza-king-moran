(() => {
'use strict';
const $ = id => document.getElementById(id);
const suppliers=['المصنع','مخبز جومو','مورد دقيق','مورد بيبسى','كورنر'];
let invItems=[], invDocs=[], invLines=[], invOcrBusy=false, invSourceFile=null, invAnalysisCache=new Map(), invLastReconciliation=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const msg=(s,bad=false)=>{const e=$('inventoryMessage');if(e){e.textContent=s;e.style.color=bad?'#ff9b91':'';}};
const currentBranch=()=>currentManagerProfile?.branch||'';
const selectedBranch=()=>isBranchManager?currentBranch():($('inventoryBranch').value||'');
const fillSelect=(el,values,first)=>{if(!el)return;el.innerHTML=(first?'<option value="">'+esc(first)+'</option>':'')+values.map(x=>'<option>'+esc(x)+'</option>').join('');};
function linesFromText(raw){
 const out=[];
 String(raw||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean).forEach(line=>{
  let m=line.match(/^(.+?)[\t;,|]+\s*([0-9٠-٩۰-۹]+(?:[.,][0-9٠-٩۰-۹]+)?)\s*([^\d]*)$/);
  if(!m)m=line.match(/^(.+?)\s{2,}([0-9٠-٩۰-۹]+(?:[.,][0-9٠-٩۰-۹]+)?)\s*([^\d]*)$/);
  if(!m)m=line.match(/^(.+?)\s+([0-9٠-٩۰-۹]+(?:[.,][0-9٠-٩۰-۹]+)?)\s*$/);
  if(m){const digits=m[2].replace(/[٠-٩۰-۹]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)>=0?'٠١٢٣٤٥٦٧٨٩'.indexOf(d):'۰۱۲۳۴۵۶۷۸۹'.indexOf(d));out.push({name:m[1].trim().replace(/^[•*-]\s*/,''),qty:Number(digits.replace(',','.')),unit:(m[3]||'').trim()||'وحدة'});}
 });
 return out.filter(x=>x.name&&Number.isFinite(x.qty)&&x.qty>=0);
}
function renderLineEditor(rows){
 $('inventoryLineEditor').innerHTML=rows.map((x,i)=>'<div class="inventory-line"><input data-inv-name="'+i+'" value="'+esc(x.name)+'" placeholder="اسم الصنف"><input data-inv-qty="'+i+'" type="number" min="0" step="0.001" value="'+esc(x.qty)+'" placeholder="الكمية"><input data-inv-unit="'+i+'" value="'+esc(x.unit||'وحدة')+'" placeholder="الوحدة"><button type="button" class="light" data-inv-remove="'+i+'">×</button></div>').join('')||'<p class="muted">لم تتم إضافة أصناف بعد.</p>';
}
function readEditor(){return [...$('inventoryLineEditor').querySelectorAll('[data-inv-name]')].map((e)=>{const i=e.dataset.invName;return {name:e.value.trim(),qty:Number($('inventoryLineEditor').querySelector('[data-inv-qty="'+i+'"]').value),unit:$('inventoryLineEditor').querySelector('[data-inv-unit="'+i+'"]').value.trim()||'وحدة'};}).filter(x=>x.name&&Number.isFinite(x.qty)&&x.qty>=0);}
function addLine(name='',qty='',unit='وحدة'){const a=readEditor();a.push({name,qty,unit});renderLineEditor(a);}
async function loadInventory(){
 if(!db||!currentUser)return;
 msg('جاري تحميل بيانات المخازن...');
 const a=await db.from('inventory_items').select('*').eq('active',true).order('supplier').order('item_name');
 let docs=[],lines=[],docError=null,lineError=null,offset=0;
 while(true){
  const page=await db.from('inventory_documents').select('*').order('doc_date',{ascending:false}).range(offset,offset+999);
  if(page.error){docError=page.error;break;}
  docs.push(...(page.data||[]));
  if(!page.data||page.data.length<1000)break;
  offset+=1000;
 }
 offset=0;
 while(true){
  const page=await db.from('inventory_document_lines').select('*').range(offset,offset+999);
  if(page.error){lineError=page.error;break;}
  lines.push(...(page.data||[]));
  if(!page.data||page.data.length<1000)break;
  offset+=1000;
 }
 const error=a.error||docError||lineError;
 if(error){msg('تعذر تحميل المخازن. تأكد من تنفيذ inventory_migration.sql في Supabase: '+error.message,true);return;}
 invItems=a.data||[];invDocs=docs;invLines=lines;
 if(isBranchManager){$('inventoryBranch').innerHTML='<option value="'+esc(currentBranch())+'">'+esc(currentBranch())+'</option>';$('inventoryBranch').value=currentBranch();$('inventoryBranch').disabled=true;}
 else {$('inventoryBranch').disabled=false;if(!$('inventoryBranch').querySelector('option[value=""]'))$('inventoryBranch').insertAdjacentHTML('afterbegin','<option value="">كل الفروع — عرض فقط</option>');}
 renderSupplierChips();renderItems();renderHistory();renderReconciliation();msg('تم تحميل بيانات المخازن.');
}
function renderItems(){
 const supplier=$('inventorySupplier').value||suppliers[0];
 const rows=invItems.filter(x=>x.supplier===supplier);
 $('inventoryItemsList').innerHTML=rows.map(x=>'<div class="inventory-item"><strong>'+esc(x.item_name)+'</strong><span>'+esc(x.unit)+'</span><button type="button" class="light" data-item-delete="'+x.id+'">حذف</button></div>').join('')||'<p class="muted">لا توجد أصناف مسجلة لهذا المورد. أضفها يدويًا أو استخرجها من ورقة المورد.</p>';
}
function renderHistory(){
 const supplier=$('inventoryHistorySupplier').value,branch=selectedBranch();
 const from=$('inventoryHistoryFrom')?.value||'',to=$('inventoryHistoryTo')?.value||'';
 const docs=invDocs.filter(d=>(!supplier||d.supplier===supplier)&&(!branch||d.branch===branch)&&(!from||d.doc_date>=from)&&(!to||d.doc_date<=to)).sort((a,b)=>String(b.doc_date).localeCompare(String(a.doc_date)));
 const rows=docs.slice(0,300).map(d=>{
  const ls=invLines.filter(x=>x.document_id===d.id);
  const type=d.doc_type==='receipt'?'إذن استلام فعلي':'كشف المحاسب';
  const details=ls.length?ls.map(x=>'<div class="inventory-item"><strong>'+esc(x.item_name)+'</strong><span>'+esc(x.quantity)+' '+esc(x.unit)+'</span></div>').join(''):'<p class="muted">لا توجد تفاصيل أصناف لهذا المستند.</p>';
  return '<tr><td>'+esc(d.doc_date)+'</td><td>'+esc(d.supplier)+'</td><td>'+esc(d.branch)+'</td><td>'+esc(d.reference_no||'—')+'</td><td><span class="inventory-status">'+type+'</span></td><td><span class="inventory-status">مسجل</span></td><td><button type="button" class="light inventory-details-btn" data-inventory-details="'+esc(d.id)+'" aria-expanded="false">عرض التفاصيل</button></td></tr><tr class="inventory-detail-row" data-inventory-detail-row="'+esc(d.id)+'" hidden><td colspan="7"><strong>تفاصيل المستند</strong><div>'+details+'</div>'+(d.notes?'<p class="muted">ملاحظات: '+esc(d.notes)+'</p>':'')+'</td></tr>';
 }).join('');
 $('inventoryHistory').innerHTML=rows?'<div class="inventory-table-wrap"><table><thead><tr><th>التاريخ</th><th>المورد</th><th>الفرع</th><th>رقم المستند</th><th>نوع المستند</th><th>الحالة</th><th>التفاصيل</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<p class="muted">لا توجد أذون أو كشوف مطابقة لخيارات البحث.</p>';
}
function renderSupplierChips(){
 const host=$('inventorySupplierChips');if(!host)return;
 host.innerHTML=suppliers.map(name=>'<button type="button" class="inventory-supplier-chip" data-inventory-supplier="'+esc(name)+'">'+esc(name)+'</button>').join('');
}
function normalizeInventoryName(value){return String(value||'').toLocaleLowerCase('ar').replace(/[أإآ]/g,'ا').replace(/[ىي]/g,'ي').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[ـ]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');}
async function extractDocumentText(blob,mime,name){
 const lower=String(name||'').toLowerCase();
 if(mime.includes('spreadsheet')||mime.includes('excel')||/\.(xlsx|xls|csv)$/.test(lower)){
  if(!window.XLSX)throw new Error('قارئ Excel غير متاح.');
  const wb=XLSX.read(await blob.arrayBuffer(),{type:'array'}),parts=[];
  wb.SheetNames.forEach(n=>{const rows=XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:false});rows.forEach(r=>parts.push(r.map(v=>String(v??'').trim()).join('  ')));});
  return parts.join('\n');
 }
 if(mime==='application/pdf'||lower.endsWith('.pdf')){
  if(!window.pdfjsLib)throw new Error('قارئ PDF غير متاح.');
  const pdf=await pdfjsLib.getDocument({data:await blob.arrayBuffer()}).promise,parts=[];
  for(let p=1;p<=Math.min(pdf.numPages,8);p++){const page=await pdf.getPage(p),content=await page.getTextContent();parts.push(content.items.map(x=>x.str).join('  '));}
  return parts.join('\n');
 }
 if(mime.startsWith('image/')){
  if(!window.Tesseract)throw new Error('محرك قراءة الصور غير متاح.');
  const result=await Tesseract.recognize(blob,'ara+eng',{logger:x=>{if(x.status==='recognizing text')msg('تحليل الصورة... '+Math.round((x.progress||0)*100)+'%');}});
  return result?.data?.text||'';
 }
 throw new Error('نوع الملف غير مدعوم للتحليل.');
}
function parseInventorySpreadsheet(blob){
 if(!window.XLSX)throw new Error('قارئ Excel غير متاح.');
 const wb=XLSX.read(blob,{type:'array'}),out=[];
 const nameHints=['اسم الصنف','الصنف','البيان','item','description','product'];
 const qtyHints=['الكمية','كمية','quantity','qty','العدد'];
 const unitHints=['الوحدة','وحدة','unit'];
 const norm=v=>normalizeInventoryName(v);
 for(const sheetName of wb.SheetNames){
  const matrix=XLSX.utils.sheet_to_json(wb.Sheets[sheetName],{header:1,raw:false,defval:''});
  let headerAt=-1,cols={name:-1,qty:-1,unit:-1};
  for(let r=0;r<Math.min(matrix.length,15);r++){
   const cells=(matrix[r]||[]).map(norm);
   const ni=cells.findIndex(v=>nameHints.some(h=>v.includes(norm(h))));
   const qi=cells.findIndex(v=>qtyHints.some(h=>v.includes(norm(h))));
   const ui=cells.findIndex(v=>unitHints.some(h=>v.includes(norm(h))));
   if(ni>=0&&qi>=0){headerAt=r;cols={name:ni,qty:qi,unit:ui};break;}
  }
  if(headerAt>=0){
   for(let r=headerAt+1;r<matrix.length;r++){
    const row=matrix[r]||[],name=String(row[cols.name]||'').trim(),rawQty=String(row[cols.qty]??'').trim();
    const qtyText=rawQty.replace(/[٠-٩۰-۹]/g,d=>{const a='٠١٢٣٤٥٦٧٨٩',b='۰۱۲۳۴۵۶۷۸۹';return String(a.indexOf(d)>=0?a.indexOf(d):b.indexOf(d));}).replace(/[٬،]/g,'').replace(/٫/g,'.').replace(/,/g,'.');
    const qty=Number(qtyText);
    if(name&&rawQty&&Number.isFinite(qty))out.push({name,qty,unit:cols.unit>=0?String(row[cols.unit]||'وحدة').trim()||'وحدة':'وحدة',review:true});
   }
  }
 }
 return out;
}
async function analyzeFactoryReceiptBlob(blob,mime,name){
 const rows=[],rawParts=[];
 const lower=String(name||'').toLowerCase();
 if(mime.startsWith('image/')){
  const prepared=await preprocessInventoryImage(blob);
  const result=await recognizeInventoryImage(prepared.blob);
  const data={...(result?.data||{}),image:{...(result?.data?.image||{}),width:prepared.width,height:prepared.height}};
  rawParts.push(data.text||'');
  rows.push(...parseFactoryReceiptWords(data));
 }else if(mime==='application/pdf'||lower.endsWith('.pdf')){
  if(!window.pdfjsLib)throw new Error('قارئ PDF غير متاح.');
  const pdf=await pdfjsLib.getDocument({data:await blob.arrayBuffer()}).promise;
  for(let p=1;p<=Math.min(pdf.numPages,10);p++){
   const page=await pdf.getPage(p),viewport=page.getViewport({scale:2.4});
   const canvas=document.createElement('canvas');canvas.width=Math.round(viewport.width);canvas.height=Math.round(viewport.height);
   await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
   const pageBlob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   if(!pageBlob)continue;
   const prepared=await preprocessInventoryImage(pageBlob);
   const result=await recognizeInventoryImage(prepared.blob);
   const data={...(result?.data||{}),image:{...(result?.data?.image||{}),width:prepared.width,height:prepared.height}};
   rawParts.push(data.text||'');
   rows.push(...parseFactoryReceiptWords(data));
  }
 }else{
  throw new Error('إذن المصنع يجب أن يكون صورة أو PDF حتى نحافظ على مواقع أعمدة الجدول.');
 }
 return {rows,raw:rawParts.join('\\n')};
}
async function analyzeInventoryDoc(doc){
 const saved=invLines.filter(x=>x.document_id===doc.id);
 if(saved.length)return {rows:saved.map(x=>({name:x.item_name,qty:Number(x.quantity),unit:x.unit||'وحدة'})),source:'manual',warning:''};
 if(!doc.source_file_path)return {rows:[],source:'none',warning:'لا توجد صورة أو بيانات أصناف محفوظة لهذا المستند.'};
 if(invAnalysisCache.has(doc.id))return invAnalysisCache.get(doc.id);
 const downloaded=await db.storage.from('inventory-documents').download(doc.source_file_path);
 if(downloaded.error)throw downloaded.error;
 const mime=doc.source_file_type||downloaded.data.type||'',name=doc.source_file_name||'';
 let rows=[],raw='';
 if(doc.supplier==='المصنع'&&doc.doc_type==='receipt'&&(mime.startsWith('image/')||mime==='application/pdf'||/\\.pdf$/i.test(name))){
  const parsed=await analyzeFactoryReceiptBlob(downloaded.data,mime,name);
  rows=parsed.rows;raw=parsed.raw;
  const result={rows,source:'spatial-ocr',warning:rows.length?'قراءة أعمدة أولية — راجع كل كود واسم ووحدة وكمية قبل الاعتماد.':'تعذر تحديد صفوف إذن المصنع من مواضع الأعمدة. لن يتم استخدام قراءة نصية بديلة حتى لا تختلط الأكواد بالكميات.',raw};
  invAnalysisCache.set(doc.id,result);return result;
 }
 if(mime.includes('spreadsheet')||mime.includes('excel')||/\\.(xlsx|xls|csv)$/i.test(name)){
  rows=parseInventorySpreadsheet(await downloaded.data.arrayBuffer());
 }
 if(!rows.length){
  raw=await extractDocumentText(downloaded.data,mime,name);
  rows=linesFromText(raw).map(x=>({...x,review:true}));
 }
 const result={rows,source:'ocr',warning:rows.length?'قراءة آلية أولية — يلزم مراجعة الكميات قبل الاعتماد.':'لم يتمكن النظام من استخراج صفوف موثوقة؛ راجع صورة المستند وأدخل البيانات يدويًا.',raw};
 invAnalysisCache.set(doc.id,result);return result;
}
async function renderReconciliation(){
 invLastReconciliation=null;
 const host=$('inventoryCompareTable'),supplier=$('inventoryCompareSupplier').value||suppliers[0],branch=selectedBranch();
 const from=$('inventoryCompareFrom').value,to=$('inventoryCompareTo').value;
 if(!from||!to){host.innerHTML='<p class="muted">حدد تاريخ البداية والنهاية لعرض المطابقة.</p>';return;}
 if(from>to){host.innerHTML='<p class="muted">تاريخ البداية لازم يكون قبل تاريخ النهاية أو مساويًا له.</p>';return;}
 const docs=invDocs.filter(d=>d.supplier===supplier&&(!branch||d.branch===branch)&&d.doc_date>=from&&d.doc_date<=to);
 if(!docs.length){host.innerHTML='<p class="muted">لا توجد مستندات لهذا المورد والفرع داخل الفترة المحددة.</p>';return;}
 host.innerHTML='<p class="muted">جاري تحليل '+docs.length+' مستند ومقارنة الأصناف والكميات...</p>';
 const actual={},account={},warnings=[],documentDetails=[];
 for(const doc of docs){
  try{
   const result=await analyzeInventoryDoc(doc),target=doc.doc_type==='receipt'?actual:account;
   if(result.warning)warnings.push(esc((doc.reference_no||doc.source_file_name||doc.id)+': '+result.warning));
   const detailRows=(result.rows||[]).map(x=>({name:String(x.name||'').trim(),qty:Number(x.qty)||0,unit:String(x.unit||'وحدة'),review:!!x.review}));
   documentDetails.push({doc,rows:detailRows,warning:result.warning||''});
   detailRows.forEach(x=>{const nameKey=normalizeInventoryName(x.name),unit=String(x.unit||'وحدة').trim()||'وحدة',unitKey=normalizeInventoryName(unit);if(!nameKey)return;const key=nameKey+'::'+unitKey;if(!target[key])target[key]={name:x.name,unit,qty:0,review:false};target[key].qty+=x.qty;target[key].review=target[key].review||x.review;});
  }catch(e){warnings.push(esc((doc.reference_no||doc.id)+': تعذر تحليل الملف — '+e.message));documentDetails.push({doc,rows:[],warning:'تعذر تحليل الملف: '+e.message});}
 }
 const keys=[...new Set([...Object.keys(actual),...Object.keys(account)])].sort((a,b)=>a.localeCompare(b,'ar'));
 const totals=keys.reduce((t,k)=>{t.actual+=actual[k]?.qty||0;t.account+=account[k]?.qty||0;return t;},{actual:0,account:0});
 invLastReconciliation={supplier,branch,from,to,actual,account,keys,documentDetails};
 const summary='<div class="inventory-item"><strong>الفترة: '+esc(from)+' إلى '+esc(to)+'</strong><span>إجمالي الاستلام: '+totals.actual+'</span><span>إجمالي كشف المحاسب: '+totals.account+'</span></div>';
 const warningHtml=warnings.length?'<div class="inventory-analysis-warning"><strong>مراجعة مطلوبة</strong><ul>'+warnings.map(x=>'<li>'+x+'</li>').join('')+'</ul></div>':'';
 const sourceDocs=await Promise.all(docs.filter(d=>d.source_file_path).map(async d=>{const signed=await db.storage.from('inventory-documents').createSignedUrl(d.source_file_path,3600);return '<li><a href="'+esc(signed.data?.signedUrl||'#')+'" target="_blank" rel="noopener">'+esc(d.source_file_name||d.reference_no||'فتح المستند')+'</a> — '+esc(d.doc_type==='receipt'?'إذن استلام':'كشف محاسب')+'</li>';}));
 const sourceHtml=sourceDocs.length?'<div class="inventory-analysis-warning"><strong>المستندات الأصلية للمراجعة</strong><ul>'+sourceDocs.join('')+'</ul></div>':'';
 const table=keys.length?'<div class="inventory-table-wrap"><table><thead><tr><th>الصنف</th><th>الوحدة</th><th>إجمالي الاستلام الفعلي</th><th>إجمالي كشف المحاسب</th><th>الفرق (فعلي - محاسب)</th><th>الحالة</th></tr></thead><tbody>'+keys.map(k=>{const a=actual[k]?.qty||0,b=account[k]?.qty||0,d=Number((a-b).toFixed(3));const review=actual[k]?.review||account[k]?.review;return '<tr><td>'+esc(actual[k]?.name||account[k]?.name||k)+'</td><td>'+esc(actual[k]?.unit||account[k]?.unit||'—')+'</td><td>'+a+'</td><td>'+b+'</td><td>'+d+'</td><td>'+(review?'<span class="inventory-status">مراجعة القراءة</span>':d===0?'<span class="inventory-status">متطابق</span>':d<0?'عجز':'زيادة')+'</td></tr>';}).join('')+'</tbody></table></div>':'<p class="muted">لم يتم استخراج صفوف قابلة للمقارنة. ارفع ملفات واضحة أو أدخل الأصناف يدويًا.</p>';
 host.innerHTML=summary+sourceHtml+warningHtml+table+'<p class="muted">التحليل الآلي استرشادي ولا يعتمد أي كمية تلقائيًا. راجع صور المستندات قبل اعتماد النتيجة.</p>';
}
function exportInventoryReconciliation(){
 try{
  if(!invLastReconciliation)throw new Error('نفّذ المطابقة للفترة المحددة أولًا.');
  if(!window.XLSX)throw new Error('مكتبة Excel غير متاحة. أعد تحميل الصفحة.');
  const r=invLastReconciliation,wb=XLSX.utils.book_new();
  const summary=[['تقرير مطابقة التوريدات'],['المورد',r.supplier],['الفرع',r.branch||'كل الفروع'],['من تاريخ',r.from],['إلى تاريخ',r.to],[],['الصنف','الوحدة','إجمالي الاستلام الفعلي','إجمالي كشف المحاسب','الفرق (فعلي - محاسب)','الحالة']];
  r.keys.forEach(k=>{const a=r.actual[k]?.qty||0,b=r.account[k]?.qty||0,d=Number((a-b).toFixed(3)),review=r.actual[k]?.review||r.account[k]?.review;summary.push([r.actual[k]?.name||r.account[k]?.name||k,r.actual[k]?.unit||r.account[k]?.unit||'',a,b,d,review?'مراجعة القراءة':d===0?'متطابق':d<0?'عجز':'زيادة']);});
  const summaryWs=XLSX.utils.aoa_to_sheet(summary);summaryWs['!cols']=[{wch:34},{wch:14},{wch:24},{wch:24},{wch:22},{wch:20}];XLSX.utils.book_append_sheet(wb,summaryWs,'ملخص المطابقة');
  const detail=[['تاريخ المستند','نوع المستند','رقم الإذن / المرجع','المورد','الفرع','اسم الملف','الصنف','الوحدة','الكمية','حالة القراءة']];
  r.documentDetails.forEach(({doc,rows,warning})=>{
   if(!rows.length)detail.push([doc.doc_date,doc.doc_type==='receipt'?'إذن استلام':'كشف محاسب',doc.reference_no||'',doc.supplier,doc.branch,doc.source_file_name||'',warning?'تعذر استخراج التفاصيل':'لا توجد أصناف مستخرجة','','',warning||'مراجعة يدوية']);
   rows.forEach(x=>detail.push([doc.doc_date,doc.doc_type==='receipt'?'إذن استلام':'كشف محاسب',doc.reference_no||'',doc.supplier,doc.branch,doc.source_file_name||'',x.name,x.unit,x.qty,x.review?'مراجعة القراءة':'قراءة أولية']));
  });
  const detailWs=XLSX.utils.aoa_to_sheet(detail);detailWs['!cols']=[{wch:14},{wch:18},{wch:22},{wch:20},{wch:18},{wch:30},{wch:34},{wch:14},{wch:14},{wch:20}];XLSX.utils.book_append_sheet(wb,detailWs,'تفاصيل كل الأذون');
  const safe=String(r.supplier||'المورد').replace(/[\\/:*?"<>|]/g,'-');XLSX.writeFile(wb,'مطابقة-'+safe+'-'+r.from+'-'+r.to+'.xlsx');
  msg('تم تصدير ملخص المطابقة وتفاصيل كل إذن داخل الفترة المحددة. راجع علامات القراءة الأولية قبل الاعتماد.');
 }catch(e){msg(e.message,true);}
}
async function saveDocument(){
 const rows=readEditor(),type=$('inventoryDocType').value,supplier=$('inventorySupplier').value,branch=selectedBranch(),date=$('inventoryDate').value;
 if(!branch||!date||(!rows.length&&!invSourceFile)){msg('اختَر فرعًا محددًا وحدد التاريخ، ثم أدخل أصنافًا أو ارفع صورة / PDF / Excel للمستند.',true);return;}
 if(rows.some(x=>!x.name||!Number.isFinite(x.qty)||x.qty<0)){msg('راجع أسماء الأصناف والكميات.',true);return;}
 const btn=$('inventorySaveBtn');btn.disabled=true;
 try{
  const h=await db.from('inventory_documents').insert({doc_type:type,supplier,branch,doc_date:date,reference_no:$('inventoryReference').value.trim()||null,notes:$('inventoryNotes').value.trim()||null,created_by:currentUser.id}).select().single();
  if(h.error)throw h.error;
  if(rows.length){
   const ins=await db.from('inventory_document_lines').insert(rows.map(x=>({document_id:h.data.id,item_name:x.name,quantity:x.qty,unit:x.unit})));
   if(ins.error){await db.from('inventory_documents').delete().eq('id',h.data.id);throw ins.error;}
  }
  if(invSourceFile){
   const safeName=String(invSourceFile.name||'document').replace(/[^a-zA-Z0-9._-]/g,'_').slice(-90)||'document';
   const path=h.data.id+'/'+Date.now()+'-'+safeName;
   const up=await db.storage.from('inventory-documents').upload(path,invSourceFile,{upsert:false,contentType:invSourceFile.type||'application/octet-stream'});
   if(up.error){await db.from('inventory_documents').delete().eq('id',h.data.id);throw new Error('تم إنشاء المستند لكن تعذر رفع الملف. نفّذ ترحيل مخزن الصور أولًا: '+up.error.message);}
   const meta=await db.from('inventory_documents').update({source_file_path:path,source_file_name:invSourceFile.name,source_file_type:invSourceFile.type||'application/octet-stream'}).eq('id',h.data.id);
   if(meta.error)throw meta.error;
  }
  msg('تم حفظ '+(type==='receipt'?'إذن الاستلام':'كشف المحاسب')+(invSourceFile?' مع الملف المرفق':'')+' بنجاح. يمكنك تحليل المستندات لاحقًا من قسم المطابقة.');
  invSourceFile=null;$('inventorySourceFileName').textContent='لم يتم اختيار ملف';$('inventorySourceFileInput').value='';
  $('inventoryReference').value='';$('inventoryNotes').value='';renderLineEditor([]);await loadInventory();
 }catch(e){msg('تعذر الحفظ: '+e.message,true);}finally{btn.disabled=false;}
}
function factoryDigits(value){
 return String(value||'').replace(/[٠-٩۰-۹]/g,d=>{const a='٠١٢٣٤٥٦٧٨٩',b='۰۱۲۳۴۵۶۷۸۹';return String(a.indexOf(d)>=0?a.indexOf(d):b.indexOf(d));}).replace(/[٬،]/g,'').replace(/٫/g,'.').replace(/,/g,'.');
}
function parseFactoryReceiptWords(data){
 // Read the factory receipt as a table: identify each printed row, then read only its fixed columns.
 const source=Array.isArray(data?.words)?data.words:[];
 const words=source.map(w=>{
  const b=w.bbox||{};
  const x0=Number(b.x0??w.x0),x1=Number(b.x1??w.x1),y0=Number(b.y0??w.y0),y1=Number(b.y1??w.y1);
  return {text:String(w.text||'').trim(),x0,x1,y0,y1,cx:(x0+x1)/2,cy:(y0+y1)/2,h:y1-y0,confidence:Number(w.confidence||0)};
 }).filter(w=>w.text&&[w.x0,w.x1,w.y0,w.y1].every(Number.isFinite)&&w.x1>w.x0&&w.y1>w.y0);
 if(!words.length)return [];
 const width=Number(data?.image?.width)||Math.max(...words.map(w=>w.x1));
 if(!width)return [];
 const digit=s=>factoryDigits(String(s||'')).replace(/[^0-9.]/g,'');
 const numeric=w=>/^\d+(?:\.\d+)?$/.test(digit(w.text));
 const clean=s=>String(s||'').replace(/[ـًٌٍَُِّْ]/g,'').trim();
 const heights=words.map(w=>w.h).filter(h=>h>3).sort((a,b)=>a-b);
 const medianHeight=heights[Math.floor(heights.length/2)]||14;
 // Allow for different baselines in Arabic/Latin words while keeping adjacent printed rows separate.
 const tolerance=Math.max(9,Math.min(24,medianHeight*.85));
 const groups=[];
 for(const w of [...words].sort((a,b)=>a.cy-b.cy)){
  let best=null,bestDistance=Infinity;
  for(const g of groups){
   const d=Math.abs(w.cy-g.cy);
   if(d<=tolerance&&d<bestDistance){best=g;bestDistance=d;}
  }
  if(best){
   best.words.push(w);
   best.cy=best.words.reduce((sum,x)=>sum+x.cy,0)/best.words.length;
   best.top=Math.min(best.top,w.y0);best.bottom=Math.max(best.bottom,w.y1);
  }else groups.push({cy:w.cy,top:w.y0,bottom:w.y1,words:[w]});
 }
 const out=[];
 for(const group of groups){
  const row=group.words;
  const inBand=(w,a,b)=>w.cx/width>=a&&w.cx/width<=b;
  const qtyCandidates=row.filter(w=>numeric(w)&&inBand(w,.36,.54));
  const codeCandidates=row.filter(w=>numeric(w)&&inBand(w,.87,1.005));
  if(!qtyCandidates.length||!codeCandidates.length)continue;
  // Choose the strongest number in each dedicated column; never borrow a number from the item-name column.
  const choose=arr=>arr.sort((a,b)=>(b.confidence||0)-(a.confidence||0))[0];
  const qtyWord=choose(qtyCandidates),codeWord=choose(codeCandidates);
  const qtyText=digit(qtyWord.text),code=digit(codeWord.text);
  const qty=Number(qtyText);
  if(!Number.isFinite(qty)||qty<0||!/^\d{1,5}$/.test(code))continue;
  const nameTokens=row.filter(w=>inBand(w,.61,.91)&&!numeric(w)).sort((a,b)=>a.cx-b.cx);
  const name=nameTokens.map(w=>clean(w.text)).filter(Boolean).join(' ').replace(/\s+/g,' ').trim();
  if(!name)continue;
  const unitTokens=row.filter(w=>inBand(w,.48,.65)&&!numeric(w));
  const unit=unitTokens.map(w=>clean(w.text)).filter(Boolean).join(' ').trim()||'';
  const confidence=Math.min(Number(qtyWord.confidence)||0,Number(codeWord.confidence)||0,...nameTokens.map(w=>Number(w.confidence)||0));
  out.push({name,qty,unit:unit||'وحدة',code,review:true,confidence});
 }
 // Avoid accidental duplicate rows caused by OCR returning overlapping line boxes.
 const seen=new Set();
 return out.filter(r=>{const k=[r.code,r.qty,r.name].join('|');if(seen.has(k))return false;seen.add(k);return true;});
}
async function preprocessInventoryImage(file){
 const bitmap=await createImageBitmap(file);
 // Factory receipts occupy the upper part of the photographed page; remove the large blank lower margin.
 const sx=0,sy=Math.round(bitmap.height*.015),sw=bitmap.width,sh=Math.round(bitmap.height*.70)-sy;
 const scale=Math.min(2.0,Math.max(1,1800/Math.max(sw,sh)));
 const canvas=document.createElement('canvas');canvas.width=Math.round(sw*scale);canvas.height=Math.round(sh*scale);
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(bitmap,sx,sy,sw,sh,0,0,canvas.width,canvas.height);bitmap.close?.();
 const image=ctx.getImageData(0,0,canvas.width,canvas.height),data=image.data;
 let sum=0,sq=0,n=data.length/4;
 for(let i=0;i<data.length;i+=4){const gray=.299*data[i]+.587*data[i+1]+.114*data[i+2];sum+=gray;sq+=gray*gray;}
 const mean=sum/n,sd=Math.sqrt(Math.max(1,sq/n-mean*mean)),contrast=1.45;
 for(let i=0;i<data.length;i+=4){let gray=.299*data[i]+.587*data[i+1]+.114*data[i+2];gray=Math.max(0,Math.min(255,(gray-mean)*contrast+150));data[i]=data[i+1]=data[i+2]=gray;}
 ctx.putImageData(image,0,0);
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
 if(!blob)throw new Error('تعذر تجهيز الصورة للتحليل.');
 return {blob,width:canvas.width,height:canvas.height};
}
async function recognizeInventoryImage(blob){
 if(!window.Tesseract)throw new Error('محرك قراءة الصور غير متاح.');
 const worker=await Tesseract.createWorker('ara+eng',1,{logger:x=>{if(x.status==='recognizing text')msg('تحليل الصورة... '+Math.round((x.progress||0)*100)+'%');}});
 try{
  // Receipt is a ruled multi-column table; use block mode, not sparse-text mode.
  await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
  return await worker.recognize(blob);
 }finally{await worker.terminate();}
}
async function scanInventory(file){
 if(!file||invOcrBusy)return;
 invOcrBusy=true;
 const uploadButton=$('inventoryUploadAnalyzeBtn');if(uploadButton)uploadButton.disabled=true;
 invSourceFile=file;$('inventorySourceFileName').textContent=file.name+' — '+Math.round(file.size/1024)+' KB';
 msg('جاري تحليل الملف...');$('inventoryOcrText').value='';renderLineEditor([]);
 try{
  const name=String(file.name||'').toLowerCase(),mime=file.type||'';
  let parsed=[],raw='';
  if(mime.startsWith('image/')){
   const supplier=$('inventorySupplier')?.value||'';
   if(supplier==='المصنع'){
    const result=await analyzeFactoryReceiptBlob(file,mime,name);
    parsed=result.rows;raw=result.raw;
   }else{
    const prepared=await preprocessInventoryImage(file);
    const result=await recognizeInventoryImage(prepared.blob);
    raw=result?.data?.text||'';
    parsed=linesFromText(raw).map(x=>({...x,review:true}));
   }
  }else if(mime==='application/pdf'||name.endsWith('.pdf')){
   const supplier=$('inventorySupplier')?.value||'';
   if(supplier==='المصنع'){
    const result=await analyzeFactoryReceiptBlob(file,mime,name);
    parsed=result.rows;raw=result.raw;
   }else{
    if(!window.pdfjsLib)throw new Error('قارئ PDF غير متاح.');
    const pdf=await pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise,parts=[];
    for(let p=1;p<=Math.min(pdf.numPages,10);p++){
     const page=await pdf.getPage(p),textContent=await page.getTextContent();
     const textLayer=textContent.items.map(x=>x.str).join('  ');
     if(textLayer.trim().length>30){parts.push(textLayer);continue;}
     const viewport=page.getViewport({scale:2}),canvas=document.createElement('canvas');canvas.width=viewport.width;canvas.height=viewport.height;
     await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
     const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
     const result=await recognizeInventoryImage(blob);parts.push(result?.data?.text||'');
     const lines=linesFromText(result?.data?.text||'').map(x=>({...x,review:true}));parsed.push(...lines);
    }
    raw=parts.join('\\n');
    if(!parsed.length)parsed=linesFromText(raw).map(x=>({...x,review:true}));
   }
  }else if(mime.includes('spreadsheet')||mime.includes('excel')||/\.(xlsx|xls|csv)$/.test(name)){
   const buffer=await file.arrayBuffer();parsed=parseInventorySpreadsheet(buffer);raw=parsed.map(x=>x.name+'  '+x.qty+'  '+x.unit).join('\n');
   if(!parsed.length)raw=await extractDocumentText(file,mime,name);
  }else throw new Error('نوع الملف غير مدعوم. ارفع صورة أو PDF أو Excel أو CSV.');
  $('inventoryOcrText').value=raw;
  if(parsed.length){
   renderLineEditor(parsed.map(x=>({name:x.name,qty:x.qty,unit:x.unit||'وحدة'})));
   $('inventoryManualEntryPanel').hidden=false;
   const low=parsed.filter(x=>Number(x.confidence||0)<55).length;
   msg('تم استخراج '+parsed.length+' صفًا مبدئيًا. '+(low?'هناك '+low+' صفوف منخفضة الثقة. ':'')+'راجع كل صنف وكمية قبل الحفظ؛ لن نعتمد القراءة تلقائيًا.');
  }else{
   $('inventoryManualEntryPanel').hidden=false;
   msg('تم فتح الملف لكن لم تُستخرج صفوف موثوقة. أدخل الأصناف والكميات يدويًا بعد مراجعة المستند.',true);
  }
 }catch(e){msg('تعذر تحليل الملف: '+e.message,true);}
 finally{invOcrBusy=false;if(uploadButton)uploadButton.disabled=false;}
}
function openInventory(){
 ['customersView','staffDirectoryView','attendanceView','deliveryRepsView','deliveryRepsMapView','deliveryOrdersView','tripsView'].forEach(id=>$(id)?.classList.add('hidden'));
 $('inventoryView').classList.remove('hidden');
 document.querySelectorAll('#appMainNav button').forEach(x=>x.classList.remove('active'));
 $('inventoryNavBtn').classList.add('active');setAppMenu(false);
 loadInventory();
}
document.addEventListener('DOMContentLoaded',()=>{
 if(!$('inventoryNavBtn'))return;
 fillSelect($('inventorySupplier'),suppliers);
 fillSelect($('inventoryHistorySupplier'),suppliers,'كل الموردين');
 fillSelect($('inventoryCompareSupplier'),suppliers);
 $('inventoryDate').value=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Cairo'});
 const today=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Cairo'});$('inventoryCompareTo').value=today;$('inventoryCompareFrom').value=today.slice(0,8)+'01';
 fillSelect($('inventoryBranch'),branches||[]);
 $('inventorySupplier').addEventListener('change',()=>{renderItems();renderHistory();});
 $('inventorySupplierChips').addEventListener('click',e=>{const b=e.target.closest('[data-inventory-supplier]');if(!b)return;$('inventorySupplier').value=b.dataset.inventorySupplier;renderItems();});
 $('inventoryHistorySupplier').addEventListener('change',renderHistory);
 ['inventoryHistoryFrom','inventoryHistoryTo'].forEach(id=>$(id).addEventListener('change',renderHistory));
 $('inventoryHistory').addEventListener('click',e=>{const b=e.target.closest('[data-inventory-details]');if(!b)return;const row=$('inventoryHistory').querySelector('[data-inventory-detail-row="'+b.dataset.inventoryDetails+'"]');if(!row)return;const opened=!row.hidden;row.hidden=opened;b.setAttribute('aria-expanded',String(!opened));b.textContent=opened?'عرض التفاصيل':'إخفاء التفاصيل';});
 $('inventoryView').addEventListener('click',e=>{const trigger=e.target.closest('.inventory-accordion-trigger');if(!trigger)return;const section=trigger.closest('.inventory-section');if(!section)return;const opened=section.classList.toggle('is-open');trigger.setAttribute('aria-expanded',String(opened));});
 $('inventoryCompareSupplier').addEventListener('change',renderReconciliation);
 $('inventoryCompareApplyBtn').addEventListener('click',()=>renderReconciliation());
 $('inventoryExportExcelBtn').addEventListener('click',exportInventoryReconciliation);
 $('inventoryBranch').addEventListener('change',()=>{renderHistory();renderReconciliation();});
 $('inventoryAddItemBtn').addEventListener('click',async()=>{const name=$('inventoryNewItem').value.trim(),supplier=$('inventorySupplier').value;if(!name)return msg('اكتب اسم الصنف أولًا.',true);const q=await db.from('inventory_items').insert({supplier,item_name:name,unit:$('inventoryNewUnit').value.trim()||'وحدة'});if(q.error)msg('تعذر إضافة الصنف: '+q.error.message,true);else{$('inventoryNewItem').value='';$('inventoryNewUnit').value='';await loadInventory();}});
 $('inventoryItemsList').addEventListener('click',async e=>{const b=e.target.closest('[data-item-delete]');if(!b||!confirm('حذف الصنف من القائمة؟'))return;const q=await db.from('inventory_items').delete().eq('id',b.dataset.itemDelete);if(q.error)msg(q.error.message,true);else await loadInventory();});
 $('inventoryAddLineBtn').addEventListener('click',()=>addLine());
 $('inventoryLineEditor').addEventListener('click',e=>{const b=e.target.closest('[data-inv-remove]');if(!b)return;const a=readEditor();a.splice(Number(b.dataset.invRemove),1);renderLineEditor(a);});
 $('inventorySaveBtn').addEventListener('click',saveDocument);
 $('inventoryManualEntryBtn').addEventListener('click',()=>{$('inventoryManualEntryPanel').hidden=false;if(!$('inventoryLineEditor').querySelector('[data-inv-name]'))addLine();$('inventoryLineEditor').scrollIntoView({behavior:'smooth',block:'center'});});
 $('inventoryUploadAnalyzeBtn').addEventListener('click',()=>$('inventorySourceFileInput').click());
 $('inventorySourceFileInput').addEventListener('change',e=>{const file=e.target.files?.[0];if(file)scanInventory(file);});
 $('inventoryRefreshBtn').addEventListener('click',loadInventory);
 $('inventoryNavBtn').addEventListener('click',openInventory);
 $('inventoryDocType').addEventListener('change',()=>{$('inventoryDocTypeLabel').textContent=$('inventoryDocType').value==='receipt'?'إذن استلام فعلي':'كشف المحاسب';});
});
window.addEventListener('pkm:inventory-open',loadInventory);
})();