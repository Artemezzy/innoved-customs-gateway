import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Paperclip,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { CertFilesPanel } from '@/components/lk/CertFilesPanel';
import { toast } from 'sonner';
import { lkApi } from '@/api/lkClient';
import { useLKLanguage } from '@/contexts/LKLanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { lkT, LKDictKey } from '@/lib/lkTranslations';
import { CertRequest, CertRequestItem } from '@/types/lk';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AutoGrowTextarea } from '@/components/lk/AutoGrowTextarea';
import { ResizableTh } from '@/components/lk/ResizableTh';
import { useResizableColumns } from '@/hooks/useResizableColumns';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

interface Props {
  requestId: number;
  request: CertRequest;
  items: CertRequestItem[];
  canEditHeader?: boolean;
}

type RequestInfoKey =
  | 'applicant_org'
  | 'applicant_address'
  | 'applicant_head'
  | 'applicant_position'
  | 'applicant_email'
  | 'manufacturer_org'
  | 'manufacturer_address'
  | 'manufacturer_country';

const PRODUCT_FIELD_KEYS: Array<{
  key: keyof Omit<CertRequestItem, 'id' | 'position_no' | 'is_checked' | 'company'>;
  labelKey: LKDictKey;
  textarea?: boolean;
  rows?: number;
  tone: 'green' | 'yellow';
}> = [
  { key: 'product', labelKey: 'th_product', tone: 'green' },
  { key: 'tech_description', labelKey: 'th_tech_description', textarea: true, rows: 4, tone: 'green' },
  { key: 'model_article', labelKey: 'th_model_article', tone: 'green' },
  { key: 'trademark', labelKey: 'th_trademark', tone: 'green' },
  { key: 'tn_ved', labelKey: 'th_tn_ved', tone: 'green' },
  { key: 'contract_invoice', labelKey: 'th_contract_invoice', tone: 'green' },
  { key: 'quantity', labelKey: 'th_quantity', tone: 'green' },
  { key: 'tr_ts', labelKey: 'th_tr_ts', textarea: true, rows: 4, tone: 'yellow' },
  { key: 'cert_form', labelKey: 'th_cert_form', tone: 'yellow' },
  { key: 'cert_scheme', labelKey: 'th_cert_scheme', tone: 'yellow' },
  { key: 'cost', labelKey: 'th_cost', tone: 'yellow' },
  { key: 'production_deadline', labelKey: 'th_production_deadline', tone: 'yellow' },
  { key: 'samples_required', labelKey: 'th_samples_required', tone: 'yellow' },
  { key: 'samples_city', labelKey: 'th_samples_city', tone: 'yellow' },
  { key: 'comment', labelKey: 'th_comment', textarea: true, rows: 3, tone: 'yellow' },
];

const toneClass = (tone: 'green' | 'yellow') =>
  tone === 'green'
    ? 'bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-900'
    : 'bg-yellow-50 dark:bg-yellow-950/30 border-yellow-200 dark:border-yellow-900';

const HIDDEN_COLUMNS_STORAGE_KEY = 'lk_cert_items_hidden_columns';
const COLUMN_WIDTHS_STORAGE_KEY = 'lk_cert_items_column_widths';

function loadHiddenColumns(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(HIDDEN_COLUMNS_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveHiddenColumns(cols: Set<string>) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(HIDDEN_COLUMNS_STORAGE_KEY, JSON.stringify(Array.from(cols)));
}

export function CertItemsPanel({ requestId, request, items, canEditHeader = false }: Props) {
  const qc = useQueryClient();
  const { language } = useLKLanguage();
  const { user } = useAuth();
  const isManager = user?.role === 'manager';
    const [identity, setIdentity] = useState({
    company: request.company || '',
    applicant_org: request.applicant_org || '',
  });

  useEffect(() => {
    setIdentity({
      company: request.company || '',
      applicant_org: request.applicant_org || '',
    });
  }, [request.company, request.applicant_org]);
  const [requestValues, setRequestValues] = useState({
    applicant_org: request.applicant_org || '',
    applicant_address: request.applicant_address || '',
    applicant_head: request.applicant_head || '',
    applicant_position: request.applicant_position || '',
    applicant_email: request.applicant_email || '',
    manufacturer_org: request.manufacturer_org || '',
    manufacturer_address: request.manufacturer_address || '',
    manufacturer_country: request.manufacturer_country || '',
  });

  const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(() => loadHiddenColumns());
  const [savingAll, setSavingAll] = useState(false);

  const { getWidth, startResize, resetWidths } = useResizableColumns(COLUMN_WIDTHS_STORAGE_KEY, 200);

  const saveAllFns = useRef<Record<number, () => Promise<void>>>({});
  const registerSaveAll = (itemId: number, fn: () => Promise<void>) => {
    saveAllFns.current[itemId] = fn;
  };
  const unregisterSaveAll = (itemId: number) => {
    delete saveAllFns.current[itemId];
  };

  const toggleColumn = (key: string) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      saveHiddenColumns(next);
      return next;
    });
  };

  const visibleFields = useMemo(
    () => PRODUCT_FIELD_KEYS.filter((f) => !hiddenColumns.has(f.key as string)),
    [hiddenColumns]
  );

  useEffect(() => {
    setRequestValues({
      applicant_org: request.applicant_org || '',
      applicant_address: request.applicant_address || '',
      applicant_head: request.applicant_head || '',
      applicant_position: request.applicant_position || '',
      applicant_email: request.applicant_email || '',
      manufacturer_org: request.manufacturer_org || '',
      manufacturer_address: request.manufacturer_address || '',
      manufacturer_country: request.manufacturer_country || '',
    });
  }, [request]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['lk', 'cert-request', requestId] });
    qc.invalidateQueries({ queryKey: ['lk', 'cert-requests'] });
  };

  const updateRequestInfo = useMutation({
    mutationFn: (data: Partial<CertRequest>) => lkApi.updateCertRequestInfo(requestId, data),
    onSuccess: () => {
      toast.success('Данные заявки сохранены');
      invalidate();
    },
    onError: (e: any) => toast.error(e?.message || 'Не удалось сохранить данные заявки'),
  });

    const saveIdentity = () => {
    if (!canEditHeader) return;

    const currentlyIncomplete =
      !(request.company || '').trim() ||
      !(request.applicant_org || '').trim();

    const company = identity.company.trim();
    const applicantOrg = identity.applicant_org.trim();

    if (currentlyIncomplete && !company) {
      toast.error(lkT('error_cert_company_required', language));
      return;
    }

    if (currentlyIncomplete && !applicantOrg) {
      toast.error(lkT('error_cert_applicant_required', language));
      return;
    }

    updateRequestInfo.mutate({
      company,
      applicant_org: applicantOrg,
    });
  };

  const addItem = useMutation({
    mutationFn: () => lkApi.addCertRequestItem(requestId),
    onSuccess: () => {
      toast.success('Позиция добавлена');
      invalidate();
    },
    onError: (e: any) => toast.error(e?.message || 'Не удалось добавить'),
  });

  const checkedItems = useMemo(() => items.filter((item) => item.is_checked), [items]);

  const generateDoc = useMutation({
    mutationFn: () => lkApi.generateCertRequestDoc(requestId, checkedItems.map((i) => i.id)),
    onError: (e: any) => toast.error(e?.message || 'Не удалось сформировать заявку'),
  });

  const setRequestField = (key: RequestInfoKey, value: string) => {
    setRequestValues((prev) => ({ ...prev, [key]: value }));
  };

  const saveRequestField = (key: RequestInfoKey) => {
    if (!canEditHeader) return;
    if (requestValues[key] !== (request[key] || '')) {
      updateRequestInfo.mutate({ [key]: requestValues[key] } as Partial<CertRequest>);
    }
  };

  const saveRequestBlock = (keys: RequestInfoKey[]) => {
    if (!canEditHeader) return;
    const diff: Partial<CertRequest> = {};
    keys.forEach((key) => {
      if (requestValues[key] !== (request[key] || '')) {
        (diff as any)[key] = requestValues[key];
      }
    });
    if (Object.keys(diff).length === 0) {
      toast.info('Нет изменений');
      return;
    }
    updateRequestInfo.mutate(diff);
  };

  const saveAllItems = async () => {
    setSavingAll(true);
    try {
      const fns = Object.values(saveAllFns.current);
      await Promise.all(fns.map((fn) => fn()));
    } finally {
      setSavingAll(false);
    }
  };

  return (
    <div className="space-y-6">
    <Card className="p-4 space-y-3">
        <h3 className="font-semibold">
          {lkT('cert_identity_title', language)}
        </h3>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`cert-company-${requestId}`}>
              {lkT('field_cert_company', language)}
            </Label>
            <Input
              id={`cert-company-${requestId}`}
              value={identity.company}
              onChange={(e) =>
                setIdentity((prev) => ({
                  ...prev,
                  company: e.target.value,
                }))
              }
              disabled={!canEditHeader || updateRequestInfo.isPending}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`cert-applicant-${requestId}`}>
              {lkT('field_cert_applicant_name', language)}
            </Label>
            <Input
              id={`cert-applicant-${requestId}`}
              value={identity.applicant_org}
              onChange={(e) =>
                setIdentity((prev) => ({
                  ...prev,
                  applicant_org: e.target.value,
                }))
              }
              disabled={!canEditHeader || updateRequestInfo.isPending}
            />
          </div>
        </div>

        {canEditHeader && (
          <>
            <p className="text-xs text-muted-foreground">
              {lkT('cert_identity_hint', language)}
            </p>
            <Button
              type="button"
              size="sm"
              onClick={saveIdentity}
              disabled={updateRequestInfo.isPending}
            >
              {lkT('btn_save_block', language)}
            </Button>
          </>
        )}
      </Card>
      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">{lkT('section_applicant', language)}</h3>
          {canEditHeader && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => saveRequestBlock(['applicant_org', 'applicant_address', 'applicant_head', 'applicant_position', 'applicant_email'])}
              disabled={updateRequestInfo.isPending}
            >
              <Save className="h-4 w-4 mr-1" />
              {lkT('btn_save_block', language)}
            </Button>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>{lkT('field_org_name', language)}</Label>
            <Input
              value={requestValues.applicant_org}
              onChange={(e) => setRequestField('applicant_org', e.target.value)}
              onBlur={() => saveRequestField('applicant_org')}
              disabled={!canEditHeader}
            />
          </div>
          <div className="space-y-1">
            <Label>{lkT('field_legal_address', language)}</Label>
            <Input
              value={requestValues.applicant_address}
              onChange={(e) => setRequestField('applicant_address', e.target.value)}
              onBlur={() => saveRequestField('applicant_address')}
              disabled={!canEditHeader}
            />
          </div>
          <div className="space-y-1">
            <Label>{lkT('field_head', language)}</Label>
            <Input
              value={requestValues.applicant_head}
              onChange={(e) => setRequestField('applicant_head', e.target.value)}
              onBlur={() => saveRequestField('applicant_head')}
              disabled={!canEditHeader}
            />
          </div>
          <div className="space-y-1">
            <Label>{lkT('field_position', language)}</Label>
            <Input
              value={requestValues.applicant_position}
              onChange={(e) => setRequestField('applicant_position', e.target.value)}
              onBlur={() => saveRequestField('applicant_position')}
              disabled={!canEditHeader}
            />
          </div>
          <div className="space-y-1">
            <Label>{lkT('field_email', language)}</Label>
            <Input
              value={requestValues.applicant_email}
              onChange={(e) => setRequestField('applicant_email', e.target.value)}
              onBlur={() => saveRequestField('applicant_email')}
              disabled={!canEditHeader}
            />
          </div>
        </div>
      </Card>

      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">{lkT('section_manufacturer', language)}</h3>
          {canEditHeader && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => saveRequestBlock(['manufacturer_org', 'manufacturer_address', 'manufacturer_country'])}
              disabled={updateRequestInfo.isPending}
            >
              <Save className="h-4 w-4 mr-1" />
              {lkT('btn_save_block', language)}
            </Button>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>{lkT('field_org_name', language)}</Label>
            <Input
              value={requestValues.manufacturer_org}
              onChange={(e) => setRequestField('manufacturer_org', e.target.value)}
              onBlur={() => saveRequestField('manufacturer_org')}
              disabled={!canEditHeader}
            />
          </div>
          <div className="space-y-1">
            <Label>{lkT('field_address', language)}</Label>
            <Input
              value={requestValues.manufacturer_address}
              onChange={(e) => setRequestField('manufacturer_address', e.target.value)}
              onBlur={() => saveRequestField('manufacturer_address')}
              disabled={!canEditHeader}
            />
          </div>
          <div className="space-y-1">
            <Label>{lkT('field_country', language)}</Label>
            <Input
              value={requestValues.manufacturer_country}
              onChange={(e) => setRequestField('manufacturer_country', e.target.value)}
              onBlur={() => saveRequestField('manufacturer_country')}
              disabled={!canEditHeader}
            />
          </div>
        </div>
      </Card>

      <div className="space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="font-semibold text-lg">{lkT('section_products', language)}</h3>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={resetWidths} title="Сбросить ширину колонок">
              Сбросить ширину
            </Button>
            <Button size="sm" variant="outline" onClick={saveAllItems} disabled={savingAll}>
              {savingAll ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Save className="h-4 w-4 mr-1" />}
              {savingAll ? 'Сохранение…' : lkT('btn_save', language)}
            </Button>
            <Button
              size="sm"
              onClick={() => generateDoc.mutate()}
              disabled={checkedItems.length === 0 || generateDoc.isPending}
            >
              <FileText className="h-4 w-4 mr-1" />
              {generateDoc.isPending ? 'Формирование…' : lkT('btn_generate_request', language)}
            </Button>
            <Button size="sm" variant="outline" onClick={() => addItem.mutate()} disabled={addItem.isPending}>
              <Plus className="h-4 w-4 mr-1" />
              {addItem.isPending ? 'Добавление…' : lkT('btn_add_item', language)}
            </Button>
          </div>
        </div>

        <div className="hidden md:block border rounded-md overflow-auto max-h-[70vh]">
          <table className="text-sm border-collapse" style={{ tableLayout: 'fixed', width: 'max-content', minWidth: '100%' }}>
            <thead className="sticky top-0 z-10 bg-background shadow-sm">
              <tr>
                <th className="p-2 border-b text-center w-10">{lkT('th_check', language)}</th>
                <th className="p-2 border-b text-center w-10">{lkT('th_number', language)}</th>
                {visibleFields.map((f) => (
                  <ResizableTh
                    key={f.key as string}
                    width={getWidth(f.key as string)}
                    onResizeStart={(e) => startResize(f.key as string, e)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>{lkT(f.labelKey, language)}</span>
                      <button
                        type="button"
                        title={lkT('btn_hide_column', language)}
                        onClick={() => toggleColumn(f.key as string)}
                        className="text-muted-foreground hover:text-foreground shrink-0"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </ResizableTh>
                ))}
                <th className="p-2 border-b text-center w-24">{lkT('th_actions', language)}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <CertItemRow
                  key={item.id}
                  requestId={requestId}
                  item={item}
                  variant="row"
                  canDelete={items.length > 1}
                  isManager={isManager}
                  onInvalidate={invalidate}
                  visibleFields={visibleFields}
                  getWidth={getWidth}
                  registerSaveAll={registerSaveAll}
                  unregisterSaveAll={unregisterSaveAll}
                />
              ))}
            </tbody>
          </table>
        </div>

        {hiddenColumns.size > 0 && (
          <div className="hidden md:flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
            <span>{lkT('hidden_columns_label', language)}</span>
            {PRODUCT_FIELD_KEYS.filter((f) => hiddenColumns.has(f.key as string)).map((f) => (
              <button
                key={f.key as string}
                type="button"
                onClick={() => toggleColumn(f.key as string)}
                className="flex items-center gap-1 px-2 py-1 rounded border hover:bg-muted"
              >
                <Eye className="h-3 w-3" />
                {lkT(f.labelKey, language)}
              </button>
            ))}
          </div>
        )}

        <div className="md:hidden space-y-3">
          {items.map((item) => (
            <CertItemRow
              key={item.id}
              requestId={requestId}
              item={item}
              variant="card"
              canDelete={items.length > 1}
              isManager={isManager}
              onInvalidate={invalidate}
              visibleFields={visibleFields}
              getWidth={getWidth}
              registerSaveAll={registerSaveAll}
              unregisterSaveAll={unregisterSaveAll}
            />
          ))}
        </div>

        <p className="text-xs text-muted-foreground">{lkT('footer_note_checked_items', language)}</p>
      </div>
    </div>
  );
}

interface RowProps {
  requestId: number;
  item: CertRequestItem;
  variant: 'row' | 'card';
  canDelete: boolean;
  isManager: boolean;
  onInvalidate: () => void;
  visibleFields: typeof PRODUCT_FIELD_KEYS;
  getWidth: (key: string) => number;
  registerSaveAll: (itemId: number, fn: () => Promise<void>) => void;
  unregisterSaveAll: (itemId: number) => void;
}

function CertItemRow({
  requestId,
  item,
  variant,
  canDelete,
  isManager,
  onInvalidate,
  visibleFields,
  getWidth,
  registerSaveAll,
  unregisterSaveAll,
}: RowProps) {
  const { language } = useLKLanguage();
  const [values, setValues] = useState(item);
  const [filesOpen, setFilesOpen] = useState(false);

  useEffect(() => {
    setValues(item);
  }, [item]);

  const update = useMutation({
    mutationFn: (data: Partial<CertRequestItem>) =>
      lkApi.updateCertRequestItem(requestId, item.id, data),
    onSuccess: () => onInvalidate(),
    onError: (e: any) => toast.error(e?.message || 'Не удалось сохранить'),
  });

  const remove = useMutation({
    mutationFn: () => lkApi.deleteCertRequestItem(requestId, item.id),
    onSuccess: () => {
      toast.success('Позиция удалена');
      onInvalidate();
    },
    onError: (e: any) => toast.error(e?.message || 'Не удалось удалить'),
  });

  const generateSingleDoc = useMutation({
    mutationFn: () => lkApi.generateCertRequestDoc(requestId, [item.id]),
    onError: (e: any) => toast.error(e?.message || 'Не удалось сформировать заявку'),
  });

  const confirmItem = useMutation({
    mutationFn: () => lkApi.confirmCertRequestItem(requestId, item.id),
    onSuccess: () => {
      toast.success(lkT('toast_item_confirmed', language));
      onInvalidate();
    },
    onError: (e: any) => toast.error(e?.message || 'Не удалось перенести позицию'),
  });

  const setField = (key: keyof CertRequestItem, v: string | boolean) =>
    setValues((prev) => ({ ...prev, [key]: v }));

  const saveIfChanged = (key: keyof CertRequestItem) => {
    if ((values as any)[key] !== (item as any)[key]) {
      update.mutate({ [key]: (values as any)[key] } as Partial<CertRequestItem>);
    }
  };

  useEffect(() => {
    registerSaveAll(item.id, async () => {
      const diff: Partial<CertRequestItem> = {};
      const keys: (keyof CertRequestItem)[] = ['is_checked', ...visibleFields.map((f) => f.key as keyof CertRequestItem)];
      for (const key of keys) {
        if ((values as any)[key] !== (item as any)[key]) {
          (diff as any)[key] = (values as any)[key];
        }
      }
      if (Object.keys(diff).length === 0) return;
      await lkApi.updateCertRequestItem(requestId, item.id, diff);
      onInvalidate();
    });
    return () => unregisterSaveAll(item.id);
  }, [values, item, visibleFields, requestId, registerSaveAll, unregisterSaveAll, onInvalidate]);

  const deleteBtn = canDelete ? (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="icon" variant="ghost" title={lkT('btn_delete', language)}>
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{lkT('dialog_delete_position_title', language)}{item.position_no}?</AlertDialogTitle>
          <AlertDialogDescription>{lkT('dialog_delete_position_desc', language)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{lkT('btn_cancel', language)}</AlertDialogCancel>
          <AlertDialogAction onClick={() => remove.mutate()}>{lkT('btn_delete', language)}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  ) : null;

  const busy = update.isPending;

  if (variant === 'row') {
    return (
      <>
        <tr className="border-b align-top">
          <td className="p-2 text-center">
            <Checkbox
              checked={!!values.is_checked}
              onCheckedChange={(checked) => {
                const next = !!checked;
                setField('is_checked', next);
                update.mutate({ is_checked: next });
              }}
            />
          </td>
          <td className="p-2 text-center">
            {item.position_no}
            {busy && <Loader2 className="h-3 w-3 animate-spin inline ml-1" />}
          </td>
          {visibleFields.map((f) => (
            <td
              key={f.key as string}
              className="p-2"
              style={{ width: getWidth(f.key as string), minWidth: getWidth(f.key as string), maxWidth: getWidth(f.key as string) }}
            >
              {f.textarea ? (
                <AutoGrowTextarea
                  rows={f.rows || 3}
                  value={(values as any)[f.key] || ''}
                  onChange={(e) => setField(f.key as keyof CertRequestItem, e.target.value)}
                  onBlur={() => saveIfChanged(f.key as keyof CertRequestItem)}
                  className={`w-full ${toneClass(f.tone)}`}
                />
              ) : (
                <Input
                  value={(values as any)[f.key] || ''}
                  onChange={(e) => setField(f.key as keyof CertRequestItem, e.target.value)}
                  onBlur={() => saveIfChanged(f.key as keyof CertRequestItem)}
                  className={toneClass(f.tone)}
                />
              )}
            </td>
          ))}
          <td className="p-2">
            <div className="flex items-center justify-center gap-1">
              <Button
                size="icon"
                variant="ghost"
                title={lkT('btn_generate_single', language)}
                onClick={() => generateSingleDoc.mutate()}
                disabled={generateSingleDoc.isPending}
              >
                {generateSingleDoc.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileText className="h-4 w-4" />
                )}
              </Button>
              {isManager && !item.is_confirmed && (
                <Button
                  size="icon"
                  variant="ghost"
                  title={lkT('btn_confirm_transfer', language)}
                  onClick={() => confirmItem.mutate()}
                  disabled={confirmItem.isPending}
                >
                  {confirmItem.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                </Button>
              )}
              {deleteBtn}
            </div>
          </td>
        </tr>
        <tr className="border-b">
          <td colSpan={2 + visibleFields.length + 1} className="p-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setFilesOpen((v) => !v)}
              className="w-full justify-center"
            >
              {filesOpen ? <ChevronDown className="h-4 w-4 mr-1" /> : <ChevronRight className="h-4 w-4 mr-1" />}
              <Paperclip className="h-4 w-4 mr-1" />
              {filesOpen ? lkT('btn_hide_attachments', language) : lkT('btn_show_attachments', language)}{' '}
              {lkT('label_attachments_for_position', language)}{item.position_no}
            </Button>
            {filesOpen && (
              <div className="mt-2">
                <CertFilesPanel requestId={requestId} itemId={item.id} />
              </div>
            )}
          </td>
        </tr>
      </>
    );
  }

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Checkbox
            checked={!!values.is_checked}
            onCheckedChange={(checked) => {
              const next = !!checked;
              setField('is_checked', next);
              update.mutate({ is_checked: next });
            }}
          />
          <span className="font-medium">{lkT('position_label', language)}{item.position_no}</span>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            title={lkT('btn_generate_single', language)}
            onClick={() => generateSingleDoc.mutate()}
            disabled={generateSingleDoc.isPending}
          >
            {generateSingleDoc.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileText className="h-4 w-4" />
            )}
          </Button>
          {isManager && !item.is_confirmed && (
            <Button
              size="icon"
              variant="ghost"
              title="Перенести в подтверждённые заявки"
              onClick={() => confirmItem.mutate()}
              disabled={confirmItem.isPending}
            >
              {confirmItem.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
            </Button>
          )}
          {deleteBtn}
        </div>
      </div>

      {visibleFields.map((f) => (
        <div key={f.key as string} className="space-y-1">
          <Label className="text-xs text-muted-foreground">{lkT(f.labelKey, language)}</Label>
          {f.textarea ? (
            <AutoGrowTextarea
              rows={f.rows || 3}
              value={(values as any)[f.key] || ''}
              onChange={(e) => setField(f.key as keyof CertRequestItem, e.target.value)}
              onBlur={() => saveIfChanged(f.key as keyof CertRequestItem)}
              className={toneClass(f.tone)}
            />
          ) : (
            <Input
              value={(values as any)[f.key] || ''}
              onChange={(e) => setField(f.key as keyof CertRequestItem, e.target.value)}
              onBlur={() => saveIfChanged(f.key as keyof CertRequestItem)}
              className={toneClass(f.tone)}
            />
          )}
        </div>
      ))}

      <Button
        size="sm"
        variant="ghost"
        onClick={() => setFilesOpen((v) => !v)}
        className="w-full justify-start"
      >
        {filesOpen ? <ChevronDown className="h-4 w-4 mr-1" /> : <ChevronRight className="h-4 w-4 mr-1" />}
        <Paperclip className="h-4 w-4 mr-1" />
        {lkT('label_attachments_for_position', language)}{item.position_no}
      </Button>
      {filesOpen && (
        <div className="mt-2">
          <CertFilesPanel requestId={requestId} itemId={item.id} />
        </div>
      )}
    </Card>
  );
}