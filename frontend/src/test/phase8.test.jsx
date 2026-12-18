import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { AnswerText } from '../components/assistant/AnswerParts.jsx';
import { EXPLAINERS, PAGE_INTROS } from '../content/explainers.js';
import { GLOSSARY } from '../content/glossary.js';
import AssistantPage from '../pages/Assistant/AssistantPage.jsx';
import { allNavItems } from '../routes/navigation.js';
import { assistantService } from '../services/assistant.service.js';
import { renderWithProviders } from './renderWithProviders.jsx';

vi.mock('../services/assistant.service.js', () => ({
  assistantService: { status: vi.fn(), ask: vi.fn(), chats: vi.fn(), chat: vi.fn(), remove: vi.fn(), removeAll: vi.fn() },
}));

// Made-up company and numbers.
const source = (id, extra = {}) => ({ id, title: `Aaa Bank: fact ${id}`, page: '/esg/AAA', origin: 'BRSR filing', asOfText: 'FY2025', summary: '', lines: ['ESG score: 61.2'], ...extra });
const answer = (extra = {}) => ({
  text: '**Aaa Bank** scores 61.2 [1].\n- Energy is its best part [2]', mode: 'ai', provider: 'Google Gemini', why: null, numbersChecked: 1, notes: [], personal: false, companies: ['AAA'],
  suggestions: ['How much debt does Aaa Bank have?'], sources: [source(1, { table: { caption: 'Scores', columns: ['', 'Aaa Bank'], rows: [['ESG score', '61.2']] } }), source(2)], ...extra,
});
const message = (question, a = answer()) => ({ at: '2026-12-18T05:00:00Z', question, answer: a });
const status = (extra = {}) => ({ data: { providers: [], aiOn: true, personalAi: true, examples: ['What is the ESG score of Aaa Bank?'], test: null, ...extra }, meta: {} });
const chats = [{ id: 'c1', title: 'First talk', updatedAt: '2026-12-18T05:00:00Z', count: 1 }];
const open = async (route = '/assistant') => { renderWithProviders(<AssistantPage />, { route }); await waitFor(() => expect(screen.queryByText('Try one of these:') ?? screen.queryByRole('list', { name: 'Conversation' })).toBeInTheDocument()); };
const box = () => screen.getByRole('textbox', { name: 'Your question' });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  assistantService.status.mockResolvedValue(status());
  assistantService.chats.mockResolvedValue({ data: { chats: [] }, meta: {} });
  assistantService.ask.mockImplementation(async ({ question }) => ({ data: { chatId: 'c1', title: question, message: message(question) }, meta: {} }));
});

describe('asking', () => {
  test('a question shows the answer, its table, who worded it and what to ask next', async () => {
    await open();
    await userEvent.type(box(), 'ESG score of Aaa Bank{Enter}');
    expect(assistantService.ask).toHaveBeenCalledWith({ question: 'ESG score of Aaa Bank', chatId: null, aiForPersonal: false });
    expect(await screen.findByText(/Worded by Google Gemini/)).toHaveTextContent('Its 1 number was checked against them.');
    expect(screen.getByRole('table', { name: 'Scores' })).toBeInTheDocument();
    expect(box()).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: 'How much debt does Aaa Bank have?' }));
    expect(assistantService.ask).toHaveBeenLastCalledWith({ question: 'How much debt does Aaa Bank have?', chatId: 'c1', aiForPersonal: false });
    await waitFor(() => expect(screen.getAllByText(/Worded by Google Gemini/)).toHaveLength(2));
    expect(assistantService.chat).not.toHaveBeenCalled(); // the open conversation is not loaded again
  });

  test('pressing a source number opens that source', async () => {
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'What is the ESG score of Aaa Bank?' }));
    expect(await screen.findByText('Show 2 sources')).toBeInTheDocument();
    expect(screen.queryByText('Aaa Bank: fact 2')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show source 2' }));
    const item = screen.getByText('Aaa Bank: fact 2').closest('li');
    await waitFor(() => expect(item).toHaveFocus());
    expect(within(item).getByRole('link', { name: 'Open this page in ECONEX' })).toHaveAttribute('href', '/esg/AAA');
  });

  test('a failed question goes back into the box', async () => {
    assistantService.ask.mockRejectedValue({ status: 0, message: 'network' });
    await open();
    await userEvent.type(box(), 'debt of Aaa Bank{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('did not answer in time');
    expect(box()).toHaveValue('debt of Aaa Bank');
  });

  test('Shift+Enter starts a new line, and a one-letter question is not sent', async () => {
    await open();
    await userEvent.type(box(), 'a{Enter}');
    expect(assistantService.ask).not.toHaveBeenCalled();
    fireEvent.keyDown(box(), { key: 'Enter', shiftKey: true });
    expect(assistantService.ask).not.toHaveBeenCalled();
  });

  test('a link from a company page fills the box but does not send', async () => {
    await open('/assistant?ask=Tell%20me%20about%20Aaa%20Bank');
    expect(box()).toHaveValue('Tell me about Aaa Bank');
    expect(assistantService.ask).not.toHaveBeenCalled();
  });
});

describe('who wrote it', () => {
  test.each([['no_key', /No AI is connected/], ['limit', /no requests left for today/], ['check', /did not pass the fact check/], ['busy', /did not respond/]])('%s is explained', async (why, text) => {
    assistantService.ask.mockResolvedValue({ data: { chatId: 'c1', title: 'q', message: message('q?', answer({ mode: 'builtin', provider: null, why })) }, meta: {} });
    await open();
    await userEvent.type(box(), 'q?{Enter}');
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  test('AI for personal questions is off until the user allows it', async () => {
    assistantService.ask.mockResolvedValue({ data: { chatId: 'c1', title: 'q', message: message('my portfolio', answer({ mode: 'builtin', provider: null, why: 'personal', personal: true })) }, meta: {} });
    await open();
    await userEvent.type(box(), 'my portfolio{Enter}');
    await userEvent.click(await screen.findByRole('button', { name: 'Allow AI for questions like this' }));
    expect(assistantService.ask).toHaveBeenLastCalledWith({ question: 'my portfolio', chatId: 'c1', aiForPersonal: true });
    expect(localStorage.getItem('econex:assistant-personal-ai')).toBe('on');
  });

  test('with no AI connected the page says so and offers no AI switch', async () => {
    assistantService.status.mockResolvedValue(status({ aiOn: false, personalAi: false }));
    await open();
    expect(screen.getByText(/No AI is connected yet/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Privacy/ }));
    expect(screen.getByText(/Nothing you type leaves ECONEX/)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});

describe('conversations', () => {
  test('an earlier conversation opens from its link and can be deleted', async () => {
    assistantService.chats.mockResolvedValue({ data: { chats }, meta: {} });
    assistantService.chat.mockResolvedValue({ data: { id: 'c1', title: 'First talk', messages: [message('Old question')] }, meta: {} });
    assistantService.remove.mockResolvedValue({ data: { chats: [] }, meta: {} });
    await open('/assistant?chat=c1');
    expect(screen.getByText('Old question')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Delete “First talk”' }));
    await waitFor(() => expect(screen.queryByText('Old question')).not.toBeInTheDocument());
    expect(screen.getByText('Try one of these:')).toBeInTheDocument();
  });

  test('a deleted conversation says so', async () => {
    assistantService.chat.mockRejectedValue({ status: 404, message: 'Conversation not found' });
    renderWithProviders(<AssistantPage />, { route: '/assistant?chat=gone' });
    expect(await screen.findByRole('alert')).toHaveTextContent('no longer exists');
  });

  test('an answer that arrives after another conversation was opened does not land in it', async () => {
    let finish;
    assistantService.ask.mockReturnValue(new Promise((r) => { finish = r; }));
    assistantService.chats.mockResolvedValue({ data: { chats }, meta: {} });
    assistantService.chat.mockResolvedValue({ data: { id: 'c1', title: 'First talk', messages: [message('Old question')] }, meta: {} });
    await open();
    await userEvent.type(box(), 'slow question{Enter}');
    await userEvent.click(await screen.findByRole('button', { name: /^First talk/ }));
    expect(await screen.findByText('Old question')).toBeInTheDocument();
    await act(async () => finish({ data: { chatId: 'c2', title: 'slow', message: message('slow question') }, meta: {} }));
    expect(screen.queryByText('slow question')).not.toBeInTheDocument();
  });
});

describe('test results and help', () => {
  test('missing live-AI results are stated, not hidden', async () => {
    assistantService.status.mockResolvedValue(status({ test: { results: { plan: { right: 48, questions: 54 }, guard: { wrongStopped: 9, wrong: 10, correctPassed: 5, correct: 5 } }, notes: ['A note.'], testedAt: '2026-12-18T05:00:00Z' } }));
    await open();
    await userEvent.click(screen.getByRole('button', { name: /How well it works/ }));
    expect(screen.getByText('48 of 54 questions')).toBeInTheDocument();
    expect(screen.getByText(/live AI has not been tested yet/)).toBeInTheDocument();
  });

  test('help texts exist, and the menu item is available now', () => {
    for (const k of ['assistantChat', 'assistantHow', 'assistantTests']) expect(EXPLAINERS[k]?.what).toBeTruthy();
    expect(PAGE_INTROS.assistant.steps.length).toBeGreaterThan(2);
    for (const k of ['rag', 'llm', 'citation']) expect(GLOSSARY[k]).toBeTruthy();
    expect(allNavItems.find((i) => i.path === '/assistant').phase).toBe(8);
  });

  test('text in an answer can never become HTML or a link', () => {
    const { container } = renderWithProviders(<AnswerText text={'<img src=x onerror=alert(1)> [go](javascript:alert(1)) **bold**'} />);
    expect(container.querySelector('img, a, script')).toBeNull();
    expect(container.querySelector('strong')).toHaveTextContent('bold');
  });
});
