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
  rows.push(...await parseFactoryReceiptColumns(prepared));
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
   rows.push(...await parseFactoryReceiptColumns(prepared));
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
const factoryItemCatalog={"1":{"name":"بيبرونى","unit":"كيلو"},"2":{"name":"سلامى","unit":"كيلو"},"3":{"name":"بيف توبنج","unit":"كيلو"},"4":{"name":"كفته فارم تو فورك","unit":"كيلو"},"5":{"name":"كفته تستى فود","unit":"كيلو"},"7":{"name":"برجر 50 جم","unit":"كيلو"},"8":{"name":"كبده امريكى","unit":"كيلو"},"9":{"name":"لحم استيك","unit":"كيلو"},"10":{"name":"شاورمه لحم ك","unit":"كيلو"},"11":{"name":"برجر 200 جم","unit":"كيلو"},"12":{"name":"بيف بيكون","unit":"كيلو"},"13":{"name":"برجر انجوس 100جم","unit":"كيلو"},"14":{"name":"برجر بقرى انجوس 150جم","unit":"كيلو"},"15":{"name":"سجق شرقى","unit":"كيلو"},"18":{"name":"ماجنم عادى","unit":"كيلو"},"19":{"name":"ماجنم حار","unit":"كيلو"},"20":{"name":"بانيه عادى","unit":"كيلو"},"21":{"name":"بانيه حار","unit":"كيلو"},"25":{"name":"برجر فراخ","unit":"كيلو"},"26":{"name":"شيش طاووق","unit":"كيلو"},"27":{"name":"الاجريك","unit":"كيلو"},"28":{"name":"كييف","unit":"صابع"},"29":{"name":"فراخ بيتزا","unit":"كيلو"},"30":{"name":"فاهيتا فراخ","unit":"كيلو"},"34":{"name":"شرائح دجاج عادى","unit":"كيلو"},"35":{"name":"شرائح دجاج حار","unit":"كيلو"},"36":{"name":"فراخ قطع عادى 1100","unit":"كيس"},"37":{"name":"فراخ قطع حار1100","unit":"كيس"},"40":{"name":"كاليمارى","unit":"كيلو"},"41":{"name":"كابوريا","unit":"كيلو"},"42":{"name":"تونه 170جم","unit":"علبة"},"45":{"name":"جبنه هابي تشيز ميكس","unit":"كيلو"},"46":{"name":"لبن كامل الدسم","unit":"لتر"},"47":{"name":"زبده فيرن","unit":"كيلو"},"49":{"name":"جبنه امريكى 200 شريحه","unit":"عبوة"},"52":{"name":"موزاريلا دومتى","unit":"كيلو"},"53":{"name":"جبنه شرائح مطبوخ 200","unit":"قالب"},"54":{"name":"جبنه هابى ثلاثيه","unit":"كيلو"},"55":{"name":"اصابع شيدر هالبينو","unit":"كيلو"},"56":{"name":"اصابع استيكس موتزريلا","unit":"كيلو"},"57":{"name":"موزاريلا دومتى ميكس","unit":"كيلو"},"59":{"name":"بطاطس ودجيز","unit":"كيلو"},"60":{"name":"بطاطس فريسكس","unit":"كيلو"},"61":{"name":"حلقات بصل","unit":"كيلو"},"62":{"name":"بطاطس 10ك","unit":"كرتونة"},"63":{"name":"صوص رانش 3.2 كجم","unit":"جالون"},"64":{"name":"صوص بيتزا 5 ك","unit":"جالون"},"65":{"name":"كاتشب هامونيز10ك","unit":"جالون"},"66":{"name":"باربكيو هامونيز5ك","unit":"جالون"},"67":{"name":"مايونيز هيلمان","unit":"جالون"},"68":{"name":"كاتشب بورشن جى اس اف","unit":"كرتونة"},"69":{"name":"هوت صوص كبير165جم","unit":"باكيت"},"71":{"name":"مسترده هاينز5ك","unit":"جالون"},"72":{"name":"صوص ماك","unit":"كيلو"},"73":{"name":"صوص تاى شيلى","unit":"كيلو"},"74":{"name":"صوص تشيز ديب ديكسى","unit":"جالون"},"75":{"name":"صوص هكيورى طاووق","unit":"كيلو"},"76":{"name":"صوص فاير","unit":"كيلو"},"77":{"name":"ورسشتر لافلى جاردن","unit":"زجاجه"},"78":{"name":"صوص تكساس","unit":"كيلو"},"79":{"name":"صوص بيتزا حار","unit":"كيلو"},"80":{"name":"صوص هكيورى باربيكيو","unit":"جالون"},"82":{"name":"صوص بافلو","unit":"كيلو"},"83":{"name":"chocolatr fudge cake","unit":"عدد"},"84":{"name":"plain cheese cake","unit":"عدد"},"85":{"name":"كوكيز","unit":"عدد"},"86":{"name":"صوص شيكولاتة","unit":"كيلو"},"87":{"name":"صوص كراميل","unit":"كيلو"},"88":{"name":"حلو شرقى","unit":"قطعه"},"89":{"name":"تركى مدخن","unit":"كيلو"},"90":{"name":"زيت عباد","unit":"كرتونة"},"92":{"name":"زيت شورتتنيج","unit":"كرتونة"},"93":{"name":"مشروم","unit":"كرتونة"},"94":{"name":"ارز بسمتى","unit":"كيلو"},"95":{"name":"مكرونه الضحى","unit":"كيس"},"96":{"name":"هريسه بيتزا هاينز","unit":"علبه"},"97":{"name":"ثوم مفروم 1 كيلو","unit":"كيس"},"98":{"name":"توابل عجين","unit":"كيس"},"99":{"name":"محسن عجين","unit":"كيلو"},"100":{"name":"توابل شواء","unit":"جالون"},"101":{"name":"توابل فراخ","unit":"جالون"},"102":{"name":"توابل سمك","unit":"جالون"},"103":{"name":"توابل بريانى","unit":"جالون"},"104":{"name":"توابل ديمى جلاس","unit":"جالون"},"105":{"name":"توابل ميكس جريل","unit":"جالون"},"106":{"name":"توابل دقيق","unit":"كيس"},"107":{"name":"هريسه شطه","unit":"علبه"},"108":{"name":"توابل بتر","unit":"كيلو"},"109":{"name":"سيوه زتون اخضر","unit":"جالون"},"110":{"name":"زيتون اسود شرائح 8 كجم","unit":"جالون"},"111":{"name":"زيتون اسود شرائح طبيعى 4كجم","unit":"جالون"},"112":{"name":"سيوه هالبينو","unit":"جالون"},"113":{"name":"سيوه مخلل 10 كجم","unit":"جالون"},"114":{"name":"ليمون معصفر","unit":"جالون"},"115":{"name":"أسبونشات","unit":"عدد"},"116":{"name":"اكواب مياه","unit":"عدد"},"117":{"name":"أكياس بطاطس ورق 1000","unit":"باكيت"},"118":{"name":"أكياس قمامه صغير","unit":"كيلو"},"119":{"name":"أكياس قمامه كبير","unit":"كيلو"},"120":{"name":"اكياش بورشن ساده","unit":"كيلو"},"123":{"name":"بكر استيكر ناشفيل","unit":"بكره"},"124":{"name":"بكر استيكر سى فود","unit":"بكرة"},"125":{"name":"بكر استيكر فراخ","unit":"بكرة"},"126":{"name":"بكر استيكر لحوم","unit":"بكرة"},"127":{"name":"بكر كاشير 30 م","unit":"عدد"},"128":{"name":"بورشن بطاطس صغير 400","unit":"باكيت"},"129":{"name":"بورشن بطاطس كبير 400","unit":"باكيت"},"130":{"name":"بولات 180 مللى","unit":"عدد"},"131":{"name":"بولات 360 مللى","unit":"عدد"},"132":{"name":"بولات صوص","unit":"عدد"},"133":{"name":"جوانتى شفاف","unit":"عدد"},"134":{"name":"خل فودى","unit":"عدد"},"135":{"name":"دسبنسر تواليت زهراء","unit":"عدد"},"136":{"name":"رول استرتش فيلم 30 سم","unit":"بكرة"},"137":{"name":"رول تواليت","unit":"عدد"},"138":{"name":"رول مطبخ ام تورك","unit":"عدد"},"139":{"name":"ريد كبير","unit":"عدد"},"140":{"name":"سلك مستورد","unit":"عدد"},"141":{"name":"شاليمو","unit":"عدد"},"142":{"name":"شرشوبة","unit":"عدد"},"143":{"name":"شنط سلطة مطبوعة مورن","unit":"كيلو"},"144":{"name":"شنط مطبوعة مورن كبير","unit":"كيلو"},"145":{"name":"شنط مطبوعه بيتزا كبير","unit":"كيلو"},"146":{"name":"شنط مطبوعه بيتزا صغير","unit":"كيلو"},"147":{"name":"شوك بلاستيك","unit":"عدد"},"148":{"name":"صابون ارضيه الشروق 20 لتر","unit":"جركن"},"149":{"name":"صابون عاملين الشروق 4 لتر","unit":"جركن"},"150":{"name":"صابون عملاء","unit":"جركن"},"151":{"name":"طبق ريزو مدور","unit":"عدد"},"153":{"name":"علبة مقبلات بيتزا","unit":"عدد"},"154":{"name":"فلتر هانى مستر","unit":"عدد"},"155":{"name":"فويل 1 عين للباستا","unit":"عدد"},"159":{"name":"كراسي بيتزا","unit":"كرتونة"},"160":{"name":"بوله 2 اونز مدور","unit":"عدد"},"161":{"name":"ليفه بلاستك","unit":"عدد"},"162":{"name":"مرقة دجاج كنور 6 علب","unit":"علبة"},"163":{"name":"معالق بلاستيك","unit":"عدد"},"164":{"name":"معطر ارضيات","unit":"علبة"},"168":{"name":"ملح كوكس","unit":"عدد"},"170":{"name":"مناديل سفره ساده 2000","unit":"باكيت"},"171":{"name":"مناديل مدارس 1600","unit":"باكيت"},"174":{"name":"ورق لف فويل صغير","unit":"باكيت"},"175":{"name":"ورق لف فويل كبير","unit":"باكيت"},"176":{"name":"بولات 750","unit":"عدد"},"177":{"name":"طبق 3 عين ارز ابيض","unit":"عدد"},"178":{"name":"معقم جل الشروق 4 لتر","unit":"جركن"},"179":{"name":"اكياس مدارس","unit":"كيلو"},"181":{"name":"ورق لف زبدة عادى صغير","unit":"باكيت"},"182":{"name":"ورق لف زبدة عادى كبير","unit":"باكيت"},"183":{"name":"معقم اقراص","unit":"عدد"},"191":{"name":"سكينه بلاستيك","unit":"عدد"},"192":{"name":"كاتشب كاتشي","unit":"جالون"},"193":{"name":"بكر اسبيشيال","unit":"بكره"},"194":{"name":"طبق اسود 2 عين","unit":"عدد"},"197":{"name":"كراتين كينج دام كبير دوبلكس","unit":"عدد"},"198":{"name":"كراتين كينج دم دوبلكس وسط","unit":"عدد"},"199":{"name":"سازون ايلاند","unit":"كيلو"},"200":{"name":"بطاطس","unit":"كيلو"},"201":{"name":"خضار مشكل","unit":"كيلو"},"202":{"name":"بينز","unit":"كيلو"},"203":{"name":"بنجر","unit":"كيلو"},"204":{"name":"ثوميه","unit":"كيلو"},"205":{"name":"كول سلو","unit":"كيلو"},"206":{"name":"حمص","unit":"كيلو"},"207":{"name":"سيزر حار","unit":"كيلو"},"209":{"name":"مايو طحينه","unit":"كيلو"},"210":{"name":"بوافر صوص","unit":"كيلو"},"211":{"name":"صوص مشروم جديد","unit":"كيلو"},"212":{"name":"صوص تارتار جديد","unit":"كيلو"},"213":{"name":"صوص بيستو","unit":"كيلو"},"214":{"name":"صوص كاجن","unit":"كيلو"},"219":{"name":"جمبرى 40*50","unit":"كيلو"},"227":{"name":"استربس عادى مصنع","unit":"كيلو"},"230":{"name":"استربس حار مصنع","unit":"كيلو"},"232":{"name":"بطاطس فاست دبل","unit":"كرتونة"},"233":{"name":"توابل جمبرى","unit":"كيس"},"274":{"name":"خبز تورتيلا","unit":"كرتونة"},"300":{"name":"سيراتشا صوص","unit":"عبوه"},"302":{"name":"توابل دجاج بروست جديد","unit":"كيلو"},"306":{"name":"جبنه هابى تشيز","unit":"كيلو"},"308":{"name":"كاتشب بورشن هاينز","unit":"كرتونة"},"316":{"name":"شرائح دجاج عادى .75 جم","unit":"كيلو"},"317":{"name":"شرائح دجاج حار .75 جم","unit":"كيلو"},"318":{"name":"توابل دقيق جمبرى","unit":"كيس"},"320":{"name":"صوص دريم","unit":"كيلو"},"321":{"name":"صوص ترتار جديد","unit":"كيلو"},"322":{"name":"زيت ناشيفل .750جرام","unit":"كيس"},"323":{"name":"جمبرى جامبو","unit":"كيلو"},"324":{"name":"chocolatr volcono","unit":"عدد"},"326":{"name":"برجر 150جم","unit":"كيلو"},"327":{"name":"زيت ذره الاصيل","unit":"كرتونة"},"328":{"name":"سيوه خيار مخلل 4ك","unit":"جالون"},"329":{"name":"توابل الشرق الاقصى","unit":"جالون"},"330":{"name":"عسل نحل","unit":"كيلو"},"332":{"name":"موزاريلا صوابع هابى تشيز","unit":"كيلو"},"335":{"name":"صوص محار .375جم","unit":"كيس"},"421":{"name":"صوص مشوى","unit":"كيلو"},"425":{"name":"صوص جبنه","unit":"جالون"},"432":{"name":"صوص سيراتشا جديد","unit":"كيلو"},"443":{"name":"توابل سماق","unit":"كيلو"},"445":{"name":"زبده ساندوتش","unit":"كيلو"},"446":{"name":"سمك فيليه","unit":"كيلو"},"447":{"name":"صوص انيمبا","unit":"كيلو"},"448":{"name":"صوص مسطرده","unit":"كيلو"},"449":{"name":"كراتين فاملى بوكس","unit":"عدد"},"450":{"name":"جمبرى 60*70","unit":"كيلو"},"451":{"name":"جمبرى 30*40","unit":"كيلو"},"453":{"name":"مايونيز هاينز","unit":"جالون"},"466":{"name":"كراتين كرافت كبير","unit":"عدد"},"467":{"name":"كراتين كرافت وسط","unit":"عدد"},"468":{"name":"كراتين كرافت صغير","unit":"عدد"},"470":{"name":"خل هاينز","unit":"عدد"},"473":{"name":"كراتين سينجل مور ان","unit":"عدد"},"493":{"name":"بورشن بطاطس مور ان صغير400","unit":"باكيت"},"494":{"name":"كيس بطاطس مور ان ورق1000","unit":"باكيت"},"495":{"name":"ورق زبده صغير عادى مور ان","unit":"باكيت"},"496":{"name":"ورق زبده كبير عادى مور ان","unit":"باكيت"},"497":{"name":"فويل كبير مور ان","unit":"باكيت"},"498":{"name":"فويل صغير مور ان","unit":"باكيت"},"501":{"name":"توابل بقسماط","unit":"كيلو"},"512":{"name":"هوت صوص هاينز","unit":"جالون"},"550":{"name":"هيكورى و باربيكيو","unit":"كيلو"},"551":{"name":"مرقه دجاج فاين فودز","unit":"علبه"},"574":{"name":"بورشن بطاطس مور ان كبير 400","unit":"باكيت"},"575":{"name":"توابل بريانى 2 ك","unit":"علبه"},"576":{"name":"توابل مكس جريل 1.5","unit":"علبه"},"591":{"name":"طبق اسود 2 عين","unit":"عدد"},"592":{"name":"مركب الصاله","unit":"عدد"},"596":{"name":"باربيكيو GSF","unit":"جالون"},"597":{"name":"مزيل شحوم","unit":"جالون"},"606":{"name":"توابل كبده اسكندرانى","unit":"كيلو"},"624":{"name":"موزاريلا صوابع هابى تشيز","unit":"كيلو"},"625":{"name":"زبده ساندويتش","unit":"كيلو"},"634":{"name":"صوص موران جديد","unit":"كيلو"},"635":{"name":"صوص بافلو بيتزا","unit":"كيلو"},"650":{"name":"هوت دوج حلوانى","unit":"كيلو"},"660":{"name":"شرائح دجاج 60جم","unit":"كيلو"},"770":{"name":"هانى ماسترد رمان","unit":"كيلو"},"771":{"name":"توابل ناشيفل عادى","unit":"كيس"},"772":{"name":"توابل ناشيفل حار","unit":"كيس"},"776":{"name":"زيت رويال عباد 1لتر","unit":"كرتونة"},"777":{"name":"زيت رويال ذره 1ك","unit":"كرتونة"}};
// Exact code whitelist imported from the workbook's 'مجمع' sheet (159 active codes).
const factorySheetMajmaCodes=new Set('1,3,650,12,15,4,14,13,8,9,10,18,19,20,21,26,28,29,30,34,660,227,41,219,46,47,445,54,57,55,56,624,45,61,62,63,64,512,192,596,69,71,68,67,425,83,84,85,86,87,324,77,300,776,327,89,92,94,95,96,97,98,111,110,112,113,114,328,100,102,575,576,606,108,501,443,106,233,318,771,772,329,116,119,127,494,124,125,126,193,123,130,131,132,133,470,493,574,135,137,138,141,142,143,144,145,146,147,148,149,150,178,597,151,162,551,163,164,170,497,498,495,496,183,191,194,449,473,592,466,197,467,198,468,176,199,200,201,202,203,204,205,206,213,214,79,209,210,211,550,432,634,212,73,82,635,421,322,770'.split(','));

async function recognizeFactoryNumericColumn(prepared,leftFraction,rightFraction){
 const bitmap=await createImageBitmap(prepared.blob);
 const top=Math.round(prepared.height*.105),bottom=Math.round(prepared.height*.665);
 const left=Math.round(prepared.width*leftFraction),right=Math.round(prepared.width*rightFraction);
 const sourceWidth=Math.max(1,right-left),sourceHeight=Math.max(1,bottom-top),scale=3;
 const canvas=document.createElement('canvas');canvas.width=sourceWidth*scale;canvas.height=sourceHeight*scale;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.imageSmoothingEnabled=true;ctx.drawImage(bitmap,left,top,sourceWidth,sourceHeight,0,0,canvas.width,canvas.height);bitmap.close?.();
 // Improve faint printed digits while retaining decimal points.
 const image=ctx.getImageData(0,0,canvas.width,canvas.height),px=image.data;
 for(let i=0;i<px.length;i+=4){
  const gray=.299*px[i]+.587*px[i+1]+.114*px[i+2];
  const value=gray<178?0:255;px[i]=px[i+1]=px[i+2]=value;
 }
 ctx.putImageData(image,0,0);
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
 if(!blob)return [];
 const worker=await Tesseract.createWorker('eng',1,{logger:x=>{if(x.status==='recognizing text')msg('قراءة عمود الأرقام... '+Math.round((x.progress||0)*100)+'%');}});
 try{
  await worker.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:'0123456789.',preserve_interword_spaces:'1'});
  const result=await worker.recognize(blob);
  return (result?.data?.words||[]).map(w=>{
   const b=w.bbox||{},raw=String(w.text||'').trim(),value=factoryDigits(raw).replace(/[^0-9.]/g,'');
   const cy=(Number(b.y0)+Number(b.y1))/2/scale+top;
   return {value,cy,confidence:Number(w.confidence)||0};
  }).filter(w=>/^\d+(?:\.\d+)?$/.test(w.value)&&Number.isFinite(w.cy));
 }finally{await worker.terminate();}
}
async function parseFactoryReceiptColumns(prepared){
 // The Farm to Fork printed form has fixed, separate quantity and item-code columns.
 // OCR each narrow numeric column independently to prevent Arabic item names contaminating digits.
 const [codes,quantities]=await Promise.all([
  recognizeFactoryNumericColumn(prepared,.895,.997),
  recognizeFactoryNumericColumn(prepared,.375,.495)
 ]);
 const used=new Set(),out=[];
 const tolerance=Math.max(22,prepared.height*.0095);
 for(const codeWord of codes.sort((a,b)=>a.cy-b.cy)){
  const code=codeWord.value.replace(/\.0+$/,'');
  const ref=factorySheetMajmaCodes.has(code)?factoryItemCatalog[code]:null;
  if(!ref)continue;
  let best=-1,bestDelta=Infinity;
  quantities.forEach((q,i)=>{
   if(used.has(i))return;
   const delta=Math.abs(q.cy-codeWord.cy);
   if(delta<bestDelta){bestDelta=delta;best=i;}
  });
  if(best<0||bestDelta>tolerance)continue;
  used.add(best);
  const q=quantities[best],qty=Number(q.value);
  if(!Number.isFinite(qty)||qty<0)continue;
  out.push({
   code,name:ref.name,unit:ref.unit,qty,review:true,
   confidence:Math.min(codeWord.confidence,q.confidence),
   matchSource:'مجمع-excel-code-and-separate-quantity-column',
   reviewReason:'تمت قراءة الكود والكمية من عمودين منفصلين؛ راجع الكمية قبل اعتماد الإذن.'
  });
 }
 return out;
}
async function preprocessInventoryImage(file){
 const bitmap=await createImageBitmap(file);
 // Keep the complete page: factory receipts may extend close to the bottom edge.
 // Cropping a fixed percentage silently removes valid item rows on longer receipts.
 const sw=bitmap.width,sh=bitmap.height;
 const scale=Math.min(2.6,Math.max(1.25,2200/Math.max(sw,sh)));
 const canvas=document.createElement('canvas');canvas.width=Math.round(sw*scale);canvas.height=Math.round(sh*scale);
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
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