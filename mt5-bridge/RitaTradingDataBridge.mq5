//+------------------------------------------------------------------+
//| RitaTradingDataBridge.mq5                                        |
//| Read-only MT5 data bridge for Rita Trading Platform              |
//+------------------------------------------------------------------+
#property strict
#property version "1.00"
#property description "Read-only account and market data bridge"

input string BackendURL = "http://127.0.0.1:8000/api/mt5/snapshot";
input int UpdateIntervalSeconds = 2;
input int RequestTimeoutMs = 5000;
input int HistoryUpdateIntervalSeconds = 30;
datetime last_history_upload = 0;


string JsonEscape(string value)
{
   StringReplace(value, "\\", "\\\\");
   StringReplace(value, "\"", "\\\"");
   StringReplace(value, "\r", "\\r");
   StringReplace(value, "\n", "\\n");
   StringReplace(value, "\t", "\\t");
   return value;
}

string JsonNumber(double value, int digits = 2)
{
   return DoubleToString(value, digits);
}

double GetDailyProfit()
{
   datetime now = TimeCurrent();
   MqlDateTime parts;
   TimeToStruct(now, parts);
   parts.hour = 0;
   parts.min = 0;
   parts.sec = 0;

   datetime day_start = StructToTime(parts);

   if(!HistorySelect(day_start, now))
      return 0.0;

   double total = 0.0;
   int deals = HistoryDealsTotal();

   for(int i = 0; i < deals; i++)
   {
      ulong ticket = HistoryDealGetTicket(i);
      if(ticket == 0)
         continue;

      total += HistoryDealGetDouble(ticket, DEAL_PROFIT);
      total += HistoryDealGetDouble(ticket, DEAL_SWAP);
      total += HistoryDealGetDouble(ticket, DEAL_COMMISSION);
   }

   return total;
}

string BuildSnapshot()
{
   string json = "{";

   json += "\"source\":\"mt5\",";
   json += "\"timestamp\":\"" +
           JsonEscape(TimeToString(TimeCurrent(), TIME_DATE | TIME_SECONDS)) + "\",";

   // Account information
   json += "\"account\":{";
   json += "\"login\":\"" +
           IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)) + "\",";
   json += "\"name\":\"" +
           JsonEscape(AccountInfoString(ACCOUNT_NAME)) + "\",";
   json += "\"server\":\"" +
           JsonEscape(AccountInfoString(ACCOUNT_SERVER)) + "\",";
   json += "\"company\":\"" +
           JsonEscape(AccountInfoString(ACCOUNT_COMPANY)) + "\",";
   json += "\"currency\":\"" +
           JsonEscape(AccountInfoString(ACCOUNT_CURRENCY)) + "\",";
   json += "\"leverage\":" +
           IntegerToString(AccountInfoInteger(ACCOUNT_LEVERAGE)) + ",";
   json += "\"balance\":" +
           JsonNumber(AccountInfoDouble(ACCOUNT_BALANCE)) + ",";
   json += "\"equity\":" +
           JsonNumber(AccountInfoDouble(ACCOUNT_EQUITY)) + ",";
   json += "\"profit\":" +
           JsonNumber(AccountInfoDouble(ACCOUNT_PROFIT)) + ",";
   json += "\"margin\":" +
           JsonNumber(AccountInfoDouble(ACCOUNT_MARGIN)) + ",";
   json += "\"free_margin\":" +
           JsonNumber(AccountInfoDouble(ACCOUNT_MARGIN_FREE)) + ",";
   json += "\"margin_level\":" +
           JsonNumber(AccountInfoDouble(ACCOUNT_MARGIN_LEVEL)) + ",";
   json += "\"daily_pnl\":" +
           JsonNumber(GetDailyProfit());
   json += "},";

   // Open positions
   json += "\"positions\":[";
   int position_count = PositionsTotal();

   for(int i = 0; i < position_count; i++)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0)
         continue;

      if(json[StringLen(json)-1] != '[')
         json += ",";

      json += "{";
      json += "\"ticket\":\"" + IntegerToString((long)ticket) + "\",";
      json += "\"symbol\":\"" +
              JsonEscape(PositionGetString(POSITION_SYMBOL)) + "\",";
      json += "\"type\":" +
              IntegerToString(PositionGetInteger(POSITION_TYPE)) + ",";
      json += "\"volume\":" +
              JsonNumber(PositionGetDouble(POSITION_VOLUME), 4) + ",";
      json += "\"open_price\":" +
              JsonNumber(PositionGetDouble(POSITION_PRICE_OPEN), 8) + ",";
      json += "\"current_price\":" +
              JsonNumber(PositionGetDouble(POSITION_PRICE_CURRENT), 8) + ",";
      json += "\"stop_loss\":" +
              JsonNumber(PositionGetDouble(POSITION_SL), 8) + ",";
      json += "\"take_profit\":" +
              JsonNumber(PositionGetDouble(POSITION_TP), 8) + ",";
      json += "\"profit\":" +
              JsonNumber(PositionGetDouble(POSITION_PROFIT)) + ",";
      json += "\"swap\":" +
              JsonNumber(PositionGetDouble(POSITION_SWAP)) + ",";
      json += "\"time\":\"" +
              JsonEscape(TimeToString(
                 (datetime)PositionGetInteger(POSITION_TIME),
                 TIME_DATE | TIME_SECONDS)) + "\"";
      json += "}";
   }

   json += "],";


   // Full MT5 terminal instrument catalogue (does not add symbols to Market Watch)
   json += "\"instruments\":[";
   int terminal_symbol_count = SymbolsTotal(false);
   bool first_instrument = true;
   for(int i = 0; i < terminal_symbol_count; i++)
   {
      string instrument_name = SymbolName(i, false);
      if(instrument_name == "")
         continue;
      if(!first_instrument)
         json += ",";
      first_instrument = false;
      json += "\"" + JsonEscape(instrument_name) + "\"";
   }
   json += "],";

   // Market Watch quotes
   json += "\"quotes\":[";
   int symbol_count = SymbolsTotal(true);
   bool first_quote = true;

   for(int i = 0; i < symbol_count; i++)
   {
      string symbol = SymbolName(i, true);
      if(symbol == "")
         continue;

      MqlTick tick;
      if(!SymbolInfoTick(symbol, tick))
         continue;

      if(!first_quote)
         json += ",";
      first_quote = false;

      int digits = (int)SymbolInfoInteger(symbol, SYMBOL_DIGITS);

      json += "{";
      json += "\"symbol\":\"" + JsonEscape(symbol) + "\",";
      json += "\"bid\":" + JsonNumber(tick.bid, digits) + ",";
      json += "\"ask\":" + JsonNumber(tick.ask, digits) + ",";
      json += "\"last\":" + JsonNumber(tick.last, digits) + ",";
      json += "\"spread\":" +
              JsonNumber((tick.ask - tick.bid), digits) + ",";
      json += "\"time\":\"" +
              JsonEscape(TimeToString(
                 (datetime)tick.time, TIME_DATE | TIME_SECONDS)) + "\"";
      json += "}";
   }

   json += "]";
   json += "}";

   return json;
}


string ExtractJsonString(string source, string field)
{
   string marker = "\"" + field + "\":\"";
   int start = StringFind(source, marker);
   if(start < 0)
      return "";
   start += StringLen(marker);
   int finish = StringFind(source, "\"", start);
   if(finish < 0)
      return "";
   return StringSubstr(source, start, finish - start);
}

int ExtractJsonInteger(string source, string field, int fallback)
{
   string marker = "\"" + field + "\":";
   int start = StringFind(source, marker);
   if(start < 0)
      return fallback;
   start += StringLen(marker);
   int finish = StringFind(source, ",", start);
   if(finish < 0)
      finish = StringFind(source, "}", start);
   if(finish < 0)
      return fallback;
   return (int)StringToInteger(StringSubstr(source, start, finish - start));
}

ENUM_TIMEFRAMES ParseCandleTimeframe(string value)
{
   if(value == "M1")  return PERIOD_M1;
   if(value == "M5")  return PERIOD_M5;
   if(value == "M15") return PERIOD_M15;
   if(value == "H1")  return PERIOD_H1;
   if(value == "H4")  return PERIOD_H4;
   return PERIOD_CURRENT;
}

string CandleTimestamp(datetime value)
{
   string result = TimeToString(value, TIME_DATE | TIME_SECONDS);
   StringReplace(result, ".", "-");
   StringReplace(result, " ", "T");
   return result;
}

bool PostCandleResult(string payload)
{
   char request[];
   char response[];
   string response_headers;
   int copied = StringToCharArray(payload, request, 0, WHOLE_ARRAY, CP_UTF8);
   if(copied > 0)
      ArrayResize(request, copied - 1);

   string headers = "Content-Type: application/json\r\n";
   ResetLastError();
   int status = WebRequest(
      "POST",
      "http://127.0.0.1:8000/api/mt5/candles/result",
      headers,
      RequestTimeoutMs,
      request,
      response,
      response_headers
   );

   if(status < 200 || status >= 300)
   {
      Print("RitaTradingDataBridge: Candle result upload failed. HTTP ",
            status, " Error ", GetLastError());
      return false;
   }
   return true;
}

void ProcessCandleRequest()
{
   char empty_request[];
   char response[];
   string response_headers;
   ArrayResize(empty_request, 0);

   ResetLastError();
   int status = WebRequest(
      "GET",
      "http://127.0.0.1:8000/api/mt5/candles/next-request",
      "",
      RequestTimeoutMs,
      empty_request,
      response,
      response_headers
   );

   if(status != 200)
      return;

   string response_text = CharArrayToString(response, 0, -1, CP_UTF8);
   string request_id = ExtractJsonString(response_text, "request_id");
   if(request_id == "")
      return;

   string symbol = ExtractJsonString(response_text, "symbol");
   string timeframe_text = ExtractJsonString(response_text, "timeframe");
   int count = ExtractJsonInteger(response_text, "count", 200);

   if(count < 10)
      count = 10;
   if(count > 1000)
      count = 1000;

   ENUM_TIMEFRAMES timeframe = ParseCandleTimeframe(timeframe_text);

   if(symbol == "" || timeframe == PERIOD_CURRENT)
   {
      string failed = "{\"request_id\":\"" + JsonEscape(request_id) +
         "\",\"symbol\":\"" + JsonEscape(symbol) +
         "\",\"timeframe\":\"" + JsonEscape(timeframe_text) +
         "\",\"candles\":[],\"error\":\"Invalid symbol or timeframe\"}";
      PostCandleResult(failed);
      return;
   }

   // Select only the instrument requested by the chart.
   if(!SymbolSelect(symbol, true))
   {
      int select_error = GetLastError();
      string failed = "{\"request_id\":\"" + JsonEscape(request_id) +
         "\",\"symbol\":\"" + JsonEscape(symbol) +
         "\",\"timeframe\":\"" + JsonEscape(timeframe_text) +
         "\",\"candles\":[],\"error\":\"SymbolSelect failed. MT5 error " +
         IntegerToString(select_error) + "\"}";
      PostCandleResult(failed);
      return;
   }

   MqlRates rates[];
   ArraySetAsSeries(rates, false);

   ResetLastError();
   int copied = CopyRates(symbol, timeframe, 0, count, rates);

   if(copied <= 0)
   {
      int copy_error = GetLastError();
      string failed = "{\"request_id\":\"" + JsonEscape(request_id) +
         "\",\"symbol\":\"" + JsonEscape(symbol) +
         "\",\"timeframe\":\"" + JsonEscape(timeframe_text) +
         "\",\"candles\":[],\"error\":\"CopyRates returned no data. MT5 error " +
         IntegerToString(copy_error) + "\"}";
      PostCandleResult(failed);
      return;
   }

   string payload = "{\"request_id\":\"" + JsonEscape(request_id) +
      "\",\"symbol\":\"" + JsonEscape(symbol) +
      "\",\"timeframe\":\"" + JsonEscape(timeframe_text) +
      "\",\"candles\":[";

   for(int i = 0; i < copied; i++)
   {
      if(i > 0)
         payload += ",";

      payload += "{";
      payload += "\"timestamp\":\"" + CandleTimestamp(rates[i].time) + "\",";
      payload += "\"open\":" + JsonNumber(rates[i].open, 8) + ",";
      payload += "\"high\":" + JsonNumber(rates[i].high, 8) + ",";
      payload += "\"low\":" + JsonNumber(rates[i].low, 8) + ",";
      payload += "\"close\":" + JsonNumber(rates[i].close, 8) + ",";
      payload += "\"tick_volume\":" + IntegerToString((long)rates[i].tick_volume) + ",";
      payload += "\"spread\":" + IntegerToString(rates[i].spread);
      payload += "}";
   }

   payload += "],\"error\":null}";
   PostCandleResult(payload);
}

void SendSnapshot()
{
   string payload = BuildSnapshot();

   char request[];
   char response[];
   string response_headers;

   int copied = StringToCharArray(
      payload, request, 0, WHOLE_ARRAY, CP_UTF8
   );

   if(copied > 0)
      ArrayResize(request, copied - 1);

   string headers = "Content-Type: application/json\r\n";

   ResetLastError();

   int status = WebRequest(
      "POST",
      BackendURL,
      headers,
      RequestTimeoutMs,
      request,
      response,
      response_headers
   );

   if(status == -1)
   {
      Print("RitaTradingDataBridge: WebRequest failed. Error: ",
            GetLastError());
      return;
   }

   if(status < 200 || status >= 300)
   {
      Print("RitaTradingDataBridge: Backend returned HTTP ", status);
      return;
   }

   Print("RitaTradingDataBridge: Snapshot sent successfully. HTTP ", status);
}


string HistoryEntryName(long entry)
{
   if(entry == DEAL_ENTRY_IN) return "IN";
   if(entry == DEAL_ENTRY_OUT) return "OUT";
   if(entry == DEAL_ENTRY_OUT_BY) return "OUT_BY";
   if(entry == DEAL_ENTRY_INOUT) return "INOUT";
   return "OTHER";
}

string HistoryDealTypeName(long type)
{
   if(type == DEAL_TYPE_BUY) return "BUY";
   if(type == DEAL_TYPE_SELL) return "SELL";
   return "OTHER";
}

void SendTradeHistory()
{
   datetime local_now = TimeLocal();

   if(last_history_upload > 0 &&
      local_now - last_history_upload < HistoryUpdateIntervalSeconds)
      return;

   last_history_upload = local_now;

   if(!HistorySelect(0, TimeCurrent()))
   {
      Print("RitaTradingDataBridge: HistorySelect failed. Error: ",
            GetLastError());
      return;
   }

   int total = HistoryDealsTotal();
   string json = "{";
   json += "\"account\":{";
   json += "\"login\":\"" +
           IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)) + "\",";
   json += "\"server\":\"" +
           JsonEscape(AccountInfoString(ACCOUNT_SERVER)) + "\",";
   json += "\"currency\":\"" +
           JsonEscape(AccountInfoString(ACCOUNT_CURRENCY)) + "\"";
   json += "},";
   json += "\"deals\":[";

   int included = 0;

   for(int i = 0; i < total; i++)
   {
      ulong ticket = HistoryDealGetTicket(i);
      if(ticket == 0)
         continue;

      long position_id =
         HistoryDealGetInteger(ticket, DEAL_POSITION_ID);

      if(position_id <= 0)
         continue;

      if(included > 0)
         json += ",";

      long entry = HistoryDealGetInteger(ticket, DEAL_ENTRY);
      long type = HistoryDealGetInteger(ticket, DEAL_TYPE);
      datetime deal_time =
         (datetime)HistoryDealGetInteger(ticket, DEAL_TIME);

      json += "{";
      json += "\"deal_ticket\":" +
              IntegerToString((long)ticket) + ",";
      json += "\"position_id\":" +
              IntegerToString(position_id) + ",";
      json += "\"entry_type\":\"" + HistoryEntryName(entry) + "\",";
      json += "\"deal_type\":\"" + HistoryDealTypeName(type) + "\",";
      json += "\"symbol\":\"" +
              JsonEscape(HistoryDealGetString(ticket, DEAL_SYMBOL)) + "\",";
      json += "\"volume\":" +
              JsonNumber(HistoryDealGetDouble(ticket, DEAL_VOLUME), 8) + ",";
      json += "\"price\":" +
              JsonNumber(HistoryDealGetDouble(ticket, DEAL_PRICE), 8) + ",";
      json += "\"profit\":" +
              JsonNumber(HistoryDealGetDouble(ticket, DEAL_PROFIT), 8) + ",";
      json += "\"commission\":" +
              JsonNumber(HistoryDealGetDouble(ticket, DEAL_COMMISSION), 8) + ",";
      json += "\"swap\":" +
              JsonNumber(HistoryDealGetDouble(ticket, DEAL_SWAP), 8) + ",";
      json += "\"fee\":" +
              JsonNumber(HistoryDealGetDouble(ticket, DEAL_FEE), 8) + ",";
      json += "\"magic\":" +
              IntegerToString(HistoryDealGetInteger(ticket, DEAL_MAGIC)) + ",";
      json += "\"comment\":\"" +
              JsonEscape(HistoryDealGetString(ticket, DEAL_COMMENT)) + "\",";
      json += "\"time\":\"" + CandleTimestamp(deal_time) + "\"";
      json += "}";

      included++;
   }

   json += "]}";

   char request[];
   char response[];
   string response_headers;

   int copied = StringToCharArray(
      json, request, 0, WHOLE_ARRAY, CP_UTF8
   );

   if(copied > 0)
      ArrayResize(request, copied - 1);

   string headers = "Content-Type: application/json\r\n";
   ResetLastError();

   int status = WebRequest(
      "POST",
      "http://127.0.0.1:8000/api/mt5/history",
      headers,
      RequestTimeoutMs,
      request,
      response,
      response_headers
   );

   if(status == -1)
   {
      Print("RitaTradingDataBridge: History upload failed. Error: ",
            GetLastError());
      return;
   }

   if(status < 200 || status >= 300)
   {
      Print("RitaTradingDataBridge: History backend returned HTTP ",
            status);
      return;
   }

   Print("RitaTradingDataBridge: History upload successful. Raw deals: ",
         included, " of ", total, ". HTTP ", status);
}


int OnInit()
{
   if(HistoryUpdateIntervalSeconds < 5)
   {
      Print("HistoryUpdateIntervalSeconds must be at least 5.");
      return INIT_PARAMETERS_INCORRECT;
   }

   if(UpdateIntervalSeconds < 1)
   {
      Print("UpdateIntervalSeconds must be at least 1.");
      return INIT_PARAMETERS_INCORRECT;
   }

   EventSetTimer(UpdateIntervalSeconds);

   Print("RitaTradingDataBridge started. Read-only mode enabled.");
   SendSnapshot();
   SendTradeHistory();

   return INIT_SUCCEEDED;
}

void OnTimer()
{
   SendSnapshot();
   ProcessCandleRequest();
   SendTradeHistory();
}

void OnDeinit(const int reason)
{
   EventKillTimer();
   Print("RitaTradingDataBridge stopped.");
}
