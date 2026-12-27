export const SAMPLE_ATDL = `<?xml version="1.0" encoding="utf-8"?>
<Strategies xmlns="http://www.fixprotocol.org/FIXatdl-1-1/Core" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">

  <Strategy name="VWAP" uiRep="VWAP" version="1" providerID="Fixify-Demo">
    <Description>Volume-Weighted Average Price execution strategy.</Description>
    <Parameter name="StartTime"        xsi:type="UTCTimestamp_t" fixTag="7602" use="required" />
    <Parameter name="EndTime"          xsi:type="UTCTimestamp_t" fixTag="7603" use="required" />
    <Parameter name="MaxParticipation" xsi:type="Percentage_t"  fixTag="7610" minValue="0.01" maxValue="1.0" defaultVal="0.25" />
    <Parameter name="AllowDarkPool"    xsi:type="Boolean_t"     fixTag="7620" defaultVal="Y" />
    <Parameter name="TimeInForce"      xsi:type="Int_t"         fixTag="59">
      <EnumPair enumID="DAY" wireValue="0" uiRep="Day" />
      <EnumPair enumID="GTC" wireValue="1" uiRep="Good Till Cancel" />
      <EnumPair enumID="GTD" wireValue="6" uiRep="Good Till Date" />
    </Parameter>
    <Parameter name="DisplayQty" xsi:type="Qty_t"    fixTag="1138" minValue="0" />
    <Parameter name="Notes"      xsi:type="String_t" fixTag="58" />
    <StrategyLayout>
      <StrategyPanel orientation="vertical" title="Schedule">
        <Control xsi:type="Clock_t"  ID="s1" label="Start Time"          parameterRef="StartTime" />
        <Control xsi:type="Clock_t"  ID="s2" label="End Time"            parameterRef="EndTime" />
        <Control xsi:type="Slider_t" ID="s3" label="Max Participation %"  parameterRef="MaxParticipation" />
      </StrategyPanel>
      <StrategyPanel orientation="vertical" title="Routing Options">
        <Control xsi:type="CheckBox_t"     ID="s4" label="Allow Dark Pool"       parameterRef="AllowDarkPool" />
        <Control xsi:type="DropDownList_t" ID="s5" label="Time In Force"         parameterRef="TimeInForce" />
        <Control xsi:type="TextField_t"    ID="s6" label="Display Qty (Iceberg)" parameterRef="DisplayQty" />
        <Control xsi:type="TextField_t"    ID="s7" label="Trader Notes"          parameterRef="Notes" />
      </StrategyPanel>
    </StrategyLayout>
  </Strategy>

  <Strategy name="TWAP" uiRep="TWAP" version="1" providerID="Fixify-Demo">
    <Description>Time-Weighted Average Price — splits the order evenly across the window.</Description>
    <Parameter name="StartTime"     xsi:type="UTCTimestamp_t" fixTag="7602" use="required" />
    <Parameter name="EndTime"       xsi:type="UTCTimestamp_t" fixTag="7603" use="required" />
    <Parameter name="SliceInterval" xsi:type="Int_t"          fixTag="7615" defaultVal="60" />
    <Parameter name="OrderType"     xsi:type="Char_t"         fixTag="40">
      <EnumPair enumID="MARKET" wireValue="1" uiRep="Market" />
      <EnumPair enumID="LIMIT"  wireValue="2" uiRep="Limit" />
      <EnumPair enumID="PEGGED" wireValue="P" uiRep="Pegged" />
    </Parameter>
    <Parameter name="LimitOffset" xsi:type="Price_t"   fixTag="7616" />
    <Parameter name="Aggressive"  xsi:type="Boolean_t" fixTag="7618" defaultVal="N" />
    <StrategyLayout>
      <StrategyPanel orientation="vertical" title="Schedule">
        <Control xsi:type="Clock_t"     ID="t1" label="Start Time"         parameterRef="StartTime" />
        <Control xsi:type="Clock_t"     ID="t2" label="End Time"           parameterRef="EndTime" />
        <Control xsi:type="TextField_t" ID="t3" label="Slice Interval (s)" parameterRef="SliceInterval" />
      </StrategyPanel>
      <StrategyPanel orientation="vertical" title="Price Settings">
        <Control xsi:type="RadioButtonList_t" ID="t4" label="Order Type"    parameterRef="OrderType" />
        <Control xsi:type="TextField_t"       ID="t5" label="Limit Offset"  parameterRef="LimitOffset" />
        <Control xsi:type="CheckBox_t"        ID="t6" label="Aggressive Mode" parameterRef="Aggressive" />
      </StrategyPanel>
    </StrategyLayout>
  </Strategy>

  <Strategy name="POV" uiRep="Percentage of Volume" version="1" providerID="Fixify-Demo">
    <Description>Participate at a fixed percentage of real-time market volume.</Description>
    <Parameter name="TargetPct" xsi:type="Percentage_t" fixTag="7630" minValue="0.01" maxValue="0.50" defaultVal="0.10" use="required" />
    <Parameter name="MinPct"    xsi:type="Percentage_t" fixTag="7631" minValue="0.00" defaultVal="0.05" />
    <Parameter name="MaxPct"    xsi:type="Percentage_t" fixTag="7632" maxValue="0.50" defaultVal="0.20" />
    <Parameter name="Venue"     xsi:type="String_t"     fixTag="7640">
      <EnumPair enumID="PRIMARY"  wireValue="PRIMARY"  uiRep="Primary Exchange" />
      <EnumPair enumID="REGIONAL" wireValue="REGIONAL" uiRep="Regional Exchanges" />
      <EnumPair enumID="ALL"      wireValue="ALL"       uiRep="All Venues" />
    </Parameter>
    <Parameter name="StartTime" xsi:type="UTCTimestamp_t" fixTag="7602" />
    <Parameter name="EndTime"   xsi:type="UTCTimestamp_t" fixTag="7603" />
    <StrategyLayout>
      <StrategyPanel orientation="vertical" title="Participation Bands">
        <Control xsi:type="Slider_t" ID="p1" label="Target Participation %" parameterRef="TargetPct" />
        <Control xsi:type="Slider_t" ID="p2" label="Min Participation %"    parameterRef="MinPct" />
        <Control xsi:type="Slider_t" ID="p3" label="Max Participation %"    parameterRef="MaxPct" />
      </StrategyPanel>
      <StrategyPanel orientation="vertical" title="Venue and Schedule">
        <Control xsi:type="DropDownList_t" ID="p4" label="Venue Selection" parameterRef="Venue" />
        <Control xsi:type="Clock_t"        ID="p5" label="Start Time"      parameterRef="StartTime" />
        <Control xsi:type="Clock_t"        ID="p6" label="End Time"        parameterRef="EndTime" />
      </StrategyPanel>
    </StrategyLayout>
  </Strategy>

</Strategies>`;
